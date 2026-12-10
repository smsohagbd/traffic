import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS, SCHEMA_SQL } from "./local-schema.ts";

type Row = Record<string, unknown>;
type BindValue = null | number | bigint | string | Uint8Array;
type StatementResult = { success: true; results: unknown[]; meta: Record<string, unknown> };

const MIGRATIONS_TABLE = "_local_migrations";

// At high request volume the same handful of SQL strings are re-used thousands of times
// per second (visits INSERT, repeat-count SELECT, redirect_links UPDATE, ...). Preparing a
// statement on every call wastes CPU; keep a prepared-statement cache keyed by SQL text.
// node:sqlite has no StatementSync.close(), so entries stay valid for the DB's lifetime.
const PREPARED_CACHE_LIMIT = 512;

function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) return path.resolve(configured);
  return path.join(process.cwd(), "data", "app.db");
}

function normalizeBindValue(value: unknown): BindValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" || typeof value === "bigint" || typeof value === "string") {
    return value;
  }
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function toPlainRow(row: Row): Row {
  // node:sqlite returns null-prototype objects. React Server Components reject
  // anything that is not a plain object when passing values to Client Components.
  return { ...row };
}

type WriteMeta = { changes: number; last_row_id: number };
type WriteJob = {
  statement: ReturnType<DatabaseSync["prepare"]>;
  bindings: BindValue[];
  resolve: (meta: WriteMeta) => void;
  reject: (error: unknown) => void;
};

/**
 * Group-commit writer.
 *
 * Writes that arrive during the same event-loop turn are collected and flushed in ONE
 * transaction (one BEGIN/COMMIT, one WAL append, one fsync, one lock acquisition) instead
 * of one transaction each. Under 400-500 req/s this collapses many small writes into a
 * handful of commits and sharply cuts the write-lock tail latency.
 *
 * Fidelity guarantees:
 *  - run() resolves only AFTER its statement is committed, so `await save()` still means
 *    "durable". (The flush happens on setImmediate, then the promise resolves.)
 *  - Before any read (first/all/raw) we flush pending writes synchronously, so a
 *    read-after-write within the same process always sees the row.
 *  - The whole group is atomic: if one statement fails, the transaction rolls back and
 *    every job in that group is rejected (SQLite has no per-row rollback).
 */
class WriteCoordinator {
  private queue: WriteJob[] = [];
  private scheduled = false;

  constructor(private readonly database: DatabaseSync) {}

  enqueue(statement: ReturnType<DatabaseSync["prepare"]>, bindings: BindValue[]): Promise<WriteMeta> {
    return new Promise<WriteMeta>((resolve, reject) => {
      this.queue.push({ statement, bindings, resolve, reject });
      if (!this.scheduled) {
        this.scheduled = true;
        setImmediate(() => this.flush());
      }
    });
  }

  /** Flush now. Safe to call from anywhere on the same thread; no-op when idle. */
  flush(): void {
    this.scheduled = false;
    if (this.queue.length === 0) return;
    const jobs = this.queue;
    this.queue = [];

    try {
      retrySync(() => this.database.exec("BEGIN IMMEDIATE"));
    } catch (error) {
      for (const job of jobs) job.reject(error);
      return;
    }

    const results: WriteMeta[] = [];
    try {
      for (const job of jobs) {
        const result = job.statement.run(...job.bindings);
        results.push({
          changes: Number(result.changes ?? 0),
          last_row_id: Number(result.lastInsertRowid ?? 0),
        });
      }
      this.database.exec("COMMIT");
    } catch (error) {
      try {
        this.database.exec("ROLLBACK");
      } catch {
        // ignore
      }
      for (const job of jobs) job.reject(error);
      return;
    }

    jobs.forEach((job, index) => job.resolve(results[index]));
  }
}

const writeCoordinators = new WeakMap<DatabaseSync, WriteCoordinator>();

function getWriteCoordinator(database: DatabaseSync): WriteCoordinator {
  let coordinator = writeCoordinators.get(database);
  if (!coordinator) {
    coordinator = new WriteCoordinator(database);
    writeCoordinators.set(database, coordinator);
  }
  return coordinator;
}

class LocalPreparedStatement {
  constructor(
    private readonly database: DatabaseSync,
    private readonly sql: string,
    private readonly bindings: BindValue[] = []
  ) {}

  bind(...values: unknown[]): LocalPreparedStatement {
    return new LocalPreparedStatement(this.database, this.sql, values.map(normalizeBindValue));
  }

  private statement() {
    const cache = getStatementCache(this.database);
    let statement = cache.get(this.sql);
    if (!statement) {
      statement = this.database.prepare(this.sql);
      if (cache.size >= PREPARED_CACHE_LIMIT) cache.clear();
      cache.set(this.sql, statement);
    }
    return statement;
  }

  async first<T = Row>(columnName?: string): Promise<T | null> {
    // Ensure any pending batched writes for this DB are committed before reading.
    getWriteCoordinator(this.database).flush();
    const raw = retrySync(() => this.statement().get(...this.bindings)) as Row | undefined;
    if (!raw) return null;
    const row = toPlainRow(raw);
    if (columnName) return (row[columnName] as T) ?? null;
    return row as T;
  }

  async all<T = Row>(): Promise<{ success: true; results: T[]; meta: Record<string, unknown> }> {
    getWriteCoordinator(this.database).flush();
    const startedAt = Date.now();
    const rows = (retrySync(() => this.statement().all(...this.bindings)) as Row[]).map(
      toPlainRow
    ) as T[];
    return {
      success: true,
      results: rows,
      meta: {
        duration: Date.now() - startedAt,
        rows_read: rows.length,
        rows_written: 0,
        changes: 0,
        last_row_id: 0,
      },
    };
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    getWriteCoordinator(this.database).flush();
    const rows = (retrySync(() => this.statement().all(...this.bindings)) as Row[]).map(toPlainRow);
    return rows.map((row) => Object.values(row) as unknown as T);
  }

  async run<T = Row>(): Promise<{ success: true; results: T[]; meta: Record<string, unknown> }> {
    const startedAt = Date.now();
    const meta = await getWriteCoordinator(this.database).enqueue(
      this.statement(),
      this.bindings
    );
    return {
      success: true,
      results: [],
      meta: {
        duration: Date.now() - startedAt,
        rows_read: 0,
        rows_written: meta.changes,
        changes: meta.changes,
        last_row_id: meta.last_row_id,
      },
    };
  }
}

class LocalD1Database {
  constructor(private readonly database: DatabaseSync) {}

  prepare(sql: string): LocalPreparedStatement {
    return new LocalPreparedStatement(this.database, sql);
  }

  async batch<T = Row>(
    statements: LocalPreparedStatement[]
  ): Promise<Array<StatementResult & { results: T[] }>> {
    // Flush pending group-commits first so they don't interleave with this transaction.
    getWriteCoordinator(this.database).flush();
    retrySync(() => this.database.exec("BEGIN IMMEDIATE"));
    try {
      const results: Array<StatementResult & { results: T[] }> = [];
      for (const statement of statements) {
        results.push(await statement.all<T>());
      }
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // D1's exec() accepts multiple ;-separated statements. Run them as one transaction so
  // schema work can never leave the DB half-migrated.
  async exec(sql: string): Promise<{ count: number; duration: number }> {
    getWriteCoordinator(this.database).flush();
    const startedAt = Date.now();
    const trimmed = sql.trim().toUpperCase();
    const mustRunOutsideTx =
      trimmed.startsWith("VACUUM") ||
      trimmed.startsWith("PRAGMA WAL_CHECKPOINT") ||
      trimmed.includes("; VACUUM") ||
      trimmed === "VACUUM;";
    if (mustRunOutsideTx) {
      retrySync(() => this.database.exec(sql));
      return { count: 0, duration: Date.now() - startedAt };
    }
    retrySync(() => this.database.exec("BEGIN IMMEDIATE"));
    try {
      this.database.exec(sql);
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
    return { count: 0, duration: Date.now() - startedAt };
  }

  withSession(): LocalD1Database {
    return this;
  }
}

const statementCaches = new WeakMap<DatabaseSync, Map<string, ReturnType<DatabaseSync["prepare"]>>>();

function getStatementCache(database: DatabaseSync) {
  let cache = statementCaches.get(database);
  if (!cache) {
    cache = new Map();
    statementCaches.set(database, cache);
  }
  return cache;
}

function isBusyError(error: unknown): boolean {
  const code = (error as { errcode?: number })?.errcode;
  // SQLITE_BUSY = 5, SQLITE_LOCKED = 6
  return code === 5 || code === 6;
}

function retrySync<T>(fn: () => T, attempts = 6): T {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return fn();
    } catch (error) {
      lastError = error;
      if (!isBusyError(error)) throw error;
      // Blocking sleep is fine here: this only runs during one-time startup
      // migration under multiple processes, never on the request hot path.
      const wait = 50 * (attempt + 1);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
    }
  }
  throw lastError;
}

function applyMigrations(database: DatabaseSync): void {
  // Multiple processes (or PM2 cluster) may start at the same instant and all try to
  // migrate. Take an exclusive write lock + re-check inside it so exactly one process
  // applies each migration; the others observe it as already applied.
  retrySync(() => database.exec("BEGIN IMMEDIATE"));
  try {
    database.exec(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`
    );

    const appliedRows = database.prepare(`SELECT name FROM ${MIGRATIONS_TABLE}`).all() as Array<{
      name: string;
    }>;
    const applied = new Set(appliedRows.map((row) => row.name));

    const existingTables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const visitsExists = existingTables.some((row) => row.name === "visits");

    if (!visitsExists) {
      database.exec(SCHEMA_SQL);
    }

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.name)) continue;
      database.exec(migration.sql);
      database
        .prepare(`INSERT OR REPLACE INTO ${MIGRATIONS_TABLE} (name, applied_at) VALUES (?, ?)`)
        .run(migration.name, Date.now());
    }

    // Fresh local installs should not be forced into Cloudflare-only mode (there are no
    // request.cf signals on a VPS). Only touch rows that still carry untouched defaults.
    database
      .prepare(
        "UPDATE redirect_settings SET cf_only_mode = 0 WHERE id = 1 AND COALESCE(updated_at, 0) = 0"
      )
      .run();

    database.exec("COMMIT");
  } catch (error) {
    try {
      database.exec("ROLLBACK");
    } catch {
      // ignore
    }
    throw error;
  }
}

function readPositiveInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function initialize(database: DatabaseSync): void {
  // Env-tunable so a bigger VPS can give SQLite more memory without code changes.
  const cacheMib = readPositiveInt("SQLITE_CACHE_MIB", 64, 8, 2048);
  const mmapMib = readPositiveInt("SQLITE_MMAP_MIB", 256, 0, 8192);
  const busyMs = readPositiveInt("SQLITE_BUSY_TIMEOUT_MS", 5000, 500, 60000);

  // Must be set BEFORE journal_mode, otherwise the switch to WAL can raise SQLITE_BUSY
  // when another connection briefly holds the DB.
  database.exec(`PRAGMA busy_timeout = ${busyMs}`);
  database.exec("PRAGMA foreign_keys = ON");
  // Switching journal_mode requires a brief exclusive lock. When several workers start
  // at once, only one can do it; the others block then see "wal" already set. Retry the
  // whole thing so simultaneous startup never throws "database is locked".
  retrySync(() => {
    try {
      database.exec("PRAGMA journal_mode = WAL");
    } catch (error) {
      // WAL not supported (in-memory / odd filesystem) is fine; BUSY is retried above.
      if (!isBusyError(error)) throw error;
      return;
    }
  }, 10);
  try {
    database.exec("PRAGMA synchronous = NORMAL");
  } catch {
    // ignore
  }
  // The default synchronous=FULL is overkill for a derived analytics DB; NORMAL in WAL
  // mode is still crash-safe at checkpoint granularity and much faster under write load.
  applyMigrations(database);
  // Re-run after migrations to make sure the intended PRAGMAs won.
  try {
    database.exec("PRAGMA synchronous = NORMAL");
    // Keep the WAL from growing unbounded; checkpoint after ~2000 pages (~8 MB).
    database.exec("PRAGMA wal_autocheckpoint = 2000");
    // Negative cache_size = KiB. 64 MiB per connection caches hot pages/indexes.
    database.exec(`PRAGMA cache_size = -${cacheMib * 1024}`);
    // Memory-map the DB for reads — big win on the analytics/admin scans.
    if (mmapMib > 0) database.exec(`PRAGMA mmap_size = ${mmapMib * 1024 * 1024}`);
    // Store temp tables/indexes in RAM instead of on disk.
    database.exec("PRAGMA temp_store = MEMORY");
    // Large negative = let SQLite size the page cache/capacity more generously.
    database.exec("PRAGMA cache_spill = ON");
  } catch {
    // ignore
  }
}

const DB_SYMBOL = Symbol.for("ptg.localDatabase");

export function getDatabase(): D1Database {
  const globalStore = globalThis as unknown as Record<symbol, LocalD1Database | undefined>;
  const existing = globalStore[DB_SYMBOL];
  if (existing) return existing as unknown as D1Database;

  const databasePath = resolveDatabasePath();
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });

  // timeout sets SQLite's busy handler at connection level (parallel to PRAGMA busy_timeout).
  // It lets a writer wait for a lock instead of failing immediately under multi-process load.
  const database = new DatabaseSync(databasePath, {
    timeout: readPositiveInt("SQLITE_BUSY_TIMEOUT_MS", 5000, 500, 60000),
  });
  initialize(database);

  const d1 = new LocalD1Database(database);
  globalStore[DB_SYMBOL] = d1;
  return d1 as unknown as D1Database;
}
