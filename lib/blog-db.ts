import type { BlogCategory, BlogCtaButton, BlogPost } from "./types";
import { isSafeHttpUrl, sanitizeSlug } from "./redirects-db.ts";

export const RESERVED_POST_SLUGS = new Set([
  "admin",
  "api",
  "blog",
  "category",
  "r",
  "about",
  "privacy-policy",
  "contact",
  "robots.txt",
  "bot.txt",
  "sitemap.xml",
  "favicon.ico",
  "_next",
  "_vinext",
]);

export function isReservedPostSlug(slug: string): boolean {
  return RESERVED_POST_SLUGS.has(sanitizeSlug(slug));
}

export function sanitizePostSlug(raw: string): string {
  return sanitizeSlug(raw).slice(0, 64);
}

export function parseCtaButtons(rawJson: string | null | undefined): BlogCtaButton[] {
  if (!rawJson) return [];
  try {
    const arr = JSON.parse(rawJson);
    if (!Array.isArray(arr)) return [];
    const out: BlogCtaButton[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const label = typeof item.label === "string" ? item.label.trim() : "";
      const url = typeof item.url === "string" ? item.url.trim() : "";
      if (!label || !isSafeHttpUrl(url)) continue;
      const style =
        item.style === "emerald" || item.style === "dark" ? item.style : "primary";
      const referrerMode =
        item.referrerMode === "origin" || item.referrerMode === "none" ? item.referrerMode : "post";
      out.push({
        label,
        url,
        style,
        subtext: typeof item.subtext === "string" ? item.subtext.trim() : undefined,
        appendSiteTag: typeof item.appendSiteTag === "boolean" ? item.appendSiteTag : true,
        referrerMode,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function normalizeCtaButtonsInput(buttons: unknown): BlogCtaButton[] {
  if (!Array.isArray(buttons)) return [];
  const out: BlogCtaButton[] = [];
  for (const item of buttons) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    if (!label && !url) continue;
    if (!label) throw new Error("CTA button label is required.");
    if (!isSafeHttpUrl(url)) {
      throw new Error(`CTA button "${label}" URL must start with http:// or https://`);
    }
    const style =
      obj.style === "emerald" || obj.style === "dark" ? obj.style : "primary";
    const referrerMode =
      obj.referrerMode === "origin" || obj.referrerMode === "none" ? obj.referrerMode : "post";
    out.push({
      label,
      url,
      style,
      subtext: typeof obj.subtext === "string" ? obj.subtext.trim() : undefined,
      appendSiteTag: typeof obj.appendSiteTag === "boolean" ? obj.appendSiteTag : true,
      referrerMode,
    });
  }
  return out;
}

export async function listBlogCategories(db: D1Database): Promise<BlogCategory[]> {
  try {
    const res = await db
      .prepare(
        `SELECT c.*,
          (SELECT COUNT(*) FROM blog_posts p WHERE p.category_id = c.id AND p.is_published = 1) AS post_count
         FROM blog_categories c
         ORDER BY c.sort_order ASC, c.created_at ASC`
      )
      .all<BlogCategory>();
    return res.results ?? [];
  } catch {
    return [];
  }
}

export async function createBlogCategory(
  db: D1Database,
  input: { name: string; slug?: string; description?: string; accentColor?: string; sortOrder?: number }
): Promise<BlogCategory> {
  const name = input.name.trim();
  if (!name) throw new Error("Category name is required.");
  const slug = sanitizePostSlug(input.slug || name);
  if (!slug || isReservedPostSlug(slug)) {
    throw new Error("Category slug is invalid or reserved.");
  }

  const existing = await db
    .prepare("SELECT id FROM blog_categories WHERE slug = ?")
    .bind(slug)
    .first<{ id: string }>();
  if (existing) throw new Error(`Category "${slug}" already exists.`);

  const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
  const now = Date.now();
  const accentColor = ["sky", "emerald", "amber", "violet", "rose"].includes(input.accentColor || "")
    ? String(input.accentColor)
    : "sky";
  const sortOrder = Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : 10;
  const description = (input.description ?? "").trim();

  await db
    .prepare(
      `INSERT INTO blog_categories (id, slug, name, description, accent_color, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, slug, name, description, accentColor, sortOrder, now)
    .run();

  return {
    id,
    slug,
    name,
    description,
    accent_color: accentColor,
    sort_order: sortOrder,
    created_at: now,
    post_count: 0,
  };
}

export async function deleteBlogCategory(db: D1Database, id: string): Promise<void> {
  const row = await db
    .prepare("SELECT COUNT(*) AS cnt FROM blog_posts WHERE category_id = ?")
    .bind(id)
    .first<{ cnt: number }>();
  if (Number(row?.cnt ?? 0) > 0) {
    throw new Error("Move or delete posts in this category before deleting it.");
  }
  await db.prepare("DELETE FROM blog_categories WHERE id = ?").bind(id).run();
}

export async function listBlogPosts(
  db: D1Database,
  opts: { publishedOnly?: boolean; categorySlug?: string; limit?: number } = {}
): Promise<BlogPost[]> {
  try {
    const where: string[] = [];
    const binds: unknown[] = [];

    if (opts.publishedOnly) {
      where.push("p.is_published = 1");
    }
    if (opts.categorySlug) {
      where.push("c.slug = ?");
      binds.push(sanitizePostSlug(opts.categorySlug));
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const limit = Math.min(100, Math.max(1, opts.limit ?? 50));

    const res = await db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM blog_posts p
         LEFT JOIN blog_categories c ON p.category_id = c.id
         ${whereSql}
         ORDER BY p.is_featured DESC, p.created_at DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<BlogPost>();
    return res.results ?? [];
  } catch {
    return [];
  }
}

export async function getBlogPostBySlug(
  db: D1Database,
  slug: string,
  publishedOnly = false
): Promise<BlogPost | null> {
  const clean = sanitizePostSlug(slug);
  if (!clean) return null;
  try {
    const sql = publishedOnly
      ? `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM blog_posts p
         LEFT JOIN blog_categories c ON p.category_id = c.id
         WHERE p.slug = ? AND p.is_published = 1`
      : `SELECT p.*, c.name AS category_name, c.slug AS category_slug
         FROM blog_posts p
         LEFT JOIN blog_categories c ON p.category_id = c.id
         WHERE p.slug = ?`;
    const row = await db.prepare(sql).bind(clean).first<BlogPost>();
    return row ?? null;
  } catch {
    return null;
  }
}

export async function createBlogPost(
  db: D1Database,
  input: {
    title: string;
    slug?: string;
    categoryId: string;
    excerpt: string;
    content: string;
    authorName?: string;
    readMinutes?: number;
    coverBadge?: string;
    ctaButtons?: unknown;
    isPublished?: boolean;
    isFeatured?: boolean;
  }
): Promise<BlogPost> {
  const title = input.title.trim();
  if (!title) throw new Error("Post title is required.");
  const slug = sanitizePostSlug(input.slug || title);
  if (!slug || isReservedPostSlug(slug)) {
    throw new Error(`Post slug "${slug}" is invalid or reserved.`);
  }

  const dup = await getBlogPostBySlug(db, slug, false);
  if (dup) throw new Error(`A post already exists at /${slug}`);

  const ctaButtons = normalizeCtaButtonsInput(input.ctaButtons);
  const id = `post-${crypto.randomUUID().slice(0, 8)}`;
  const now = Date.now();
  const excerpt = (input.excerpt || "").trim() || title;
  const content = (input.content || "").trim() || excerpt;
  const authorName = (input.authorName || "Editorial Team").trim();
  const readMinutes = Math.max(1, Math.min(45, Math.round(input.readMinutes ?? 4)));
  const coverBadge = (input.coverBadge || "Featured Guide").trim();
  const isPublished = input.isPublished !== false ? 1 : 0;
  const isFeatured = input.isFeatured ? 1 : 0;

  await db
    .prepare(
      `INSERT INTO blog_posts (
        id, slug, category_id, title, excerpt, content,
        author_name, read_minutes, cover_badge, cta_buttons_json,
        is_published, is_featured, views_count, cta_clicks_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    )
    .bind(
      id,
      slug,
      input.categoryId,
      title,
      excerpt,
      content,
      authorName,
      readMinutes,
      coverBadge,
      JSON.stringify(ctaButtons),
      isPublished,
      isFeatured,
      now,
      now
    )
    .run();

  return (await getBlogPostBySlug(db, slug, false))!;
}

export async function updateBlogPost(
  db: D1Database,
  id: string,
  patch: {
    title?: string;
    slug?: string;
    categoryId?: string;
    excerpt?: string;
    content?: string;
    authorName?: string;
    readMinutes?: number;
    coverBadge?: string;
    ctaButtons?: unknown;
    isPublished?: boolean;
    isFeatured?: boolean;
  }
): Promise<BlogPost | null> {
  const existing = await db.prepare("SELECT * FROM blog_posts WHERE id = ?").bind(id).first<BlogPost>();
  if (!existing) return null;

  let nextSlug = existing.slug;
  if (typeof patch.slug === "string" && patch.slug.trim()) {
    const candidate = sanitizePostSlug(patch.slug);
    if (!candidate || isReservedPostSlug(candidate)) {
      throw new Error("Post slug is invalid or reserved.");
    }
    if (candidate !== existing.slug) {
      const taken = await getBlogPostBySlug(db, candidate, false);
      if (taken) throw new Error(`Slug "/${candidate}" is already in use.`);
    }
    nextSlug = candidate;
  }

  const nextTitle = typeof patch.title === "string" && patch.title.trim() ? patch.title.trim() : existing.title;
  const nextCategory = typeof patch.categoryId === "string" && patch.categoryId ? patch.categoryId : existing.category_id;
  const nextExcerpt = typeof patch.excerpt === "string" ? patch.excerpt.trim() : existing.excerpt;
  const nextContent = typeof patch.content === "string" ? patch.content.trim() : existing.content;
  const nextAuthor =
    typeof patch.authorName === "string" && patch.authorName.trim()
      ? patch.authorName.trim()
      : existing.author_name;
  const nextReadMin =
    typeof patch.readMinutes === "number" && Number.isFinite(patch.readMinutes)
      ? Math.max(1, Math.min(45, Math.round(patch.readMinutes)))
      : existing.read_minutes;
  const nextBadge =
    typeof patch.coverBadge === "string" ? patch.coverBadge.trim() : existing.cover_badge;
  const nextCtaJson =
    patch.ctaButtons !== undefined
      ? JSON.stringify(normalizeCtaButtonsInput(patch.ctaButtons))
      : existing.cta_buttons_json;
  const nextPublished =
    typeof patch.isPublished === "boolean" ? (patch.isPublished ? 1 : 0) : existing.is_published;
  const nextFeatured =
    typeof patch.isFeatured === "boolean" ? (patch.isFeatured ? 1 : 0) : existing.is_featured;

  await db
    .prepare(
      `UPDATE blog_posts SET
        slug = ?, category_id = ?, title = ?, excerpt = ?, content = ?,
        author_name = ?, read_minutes = ?, cover_badge = ?, cta_buttons_json = ?,
        is_published = ?, is_featured = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextSlug,
      nextCategory,
      nextTitle,
      nextExcerpt,
      nextContent,
      nextAuthor,
      nextReadMin,
      nextBadge,
      nextCtaJson,
      nextPublished,
      nextFeatured,
      Date.now(),
      id
    )
    .run();

  return getBlogPostBySlug(db, nextSlug, false);
}

export async function deleteBlogPost(db: D1Database, id: string): Promise<void> {
  await db.prepare("DELETE FROM blog_posts WHERE id = ?").bind(id).run();
}

export async function recordPostView(db: D1Database, slug: string): Promise<void> {
  const clean = sanitizePostSlug(slug);
  if (!clean) return;
  try {
    await db
      .prepare("UPDATE blog_posts SET views_count = views_count + 1 WHERE slug = ?")
      .bind(clean)
      .run();
  } catch {
    // Best-effort counter update
  }
}

export async function recordPostCtaClick(db: D1Database, slug: string): Promise<void> {
  const clean = sanitizePostSlug(slug);
  if (!clean) return;
  try {
    await db
      .prepare("UPDATE blog_posts SET cta_clicks_count = cta_clicks_count + 1 WHERE slug = ?")
      .bind(clean)
      .run();
  } catch {
    // Best-effort counter update
  }
}
