"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PathAnalyticsRow, VisitRecord } from "@/lib/types";
import { RedirectManager } from "./RedirectManager";
import { BlogManager } from "./BlogManager";
import { HeaderScriptsManager } from "./HeaderScriptsManager";
import { PortalManager } from "./PortalManager";
import { VisitDetailModal } from "./VisitDetailModal";

interface PaginationMeta {
  totalFiltered: number;
  limit: number;
  offset: number;
  page: number;
  totalPages: number;
}

interface StatsSummary {
  total: number;
  realHuman: number;
  suspicious: number;
  fakeBot: number;
  datacenterVerdict: number;
  datacenterIps: number;
  residentialIps: number;
  vpnProxyIps: number;
  tzMismatch: number;
  tzMatch: number;
  avgTrustScore: number;
  uniqueFingerprints: number;
  uniqueIps: number;
  visibleNavigated: number;
  hiddenNavigated: number;
  humanSentUnconfirmed: number;
  humanClosedOrStalled: number;
  avgRedirectMs: number;
}

interface TopWebsite {
  website_id: string;
  total: number;
  real_human: number;
  bot?: number;
  human_pct?: number;
  dc_vpn: number;
  avg_score: number;
}

interface TopCountry {
  country: string;
  total: number;
  avg_score: number;
}

interface TopReferrer {
  referrer: string;
  total: number;
  real_human: number;
  dc_vpn: number;
  visible_navigated: number;
  avg_score: number;
}

// Self-host check is domain-agnostic: compare against the host the admin is served from.
function isSelfHost(host: string, selfHost?: string | null): boolean {
  if (!selfHost) return false;
  const a = host.toLowerCase().replace(/^www\./, "");
  const b = selfHost.toLowerCase().replace(/^www\./, "");
  return a === b;
}

function formatReferrerHost(raw?: string | null, selfHost?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "(direct / no referrer)") return null;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (isSelfHost(host, selfHost)) {
      return null;
    }
    return u.pathname && u.pathname !== "/" ? `${host}${u.pathname}` : host;
  } catch {
    return trimmed;
  }
}

function formatTimeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function verdictBadge(verdict: string, score: number) {
  if (verdict === "REAL_HUMAN") {
    return "border-emerald-500/35 bg-emerald-500/15 text-emerald-300";
  }
  if (verdict === "SUSPICIOUS") {
    return "border-amber-500/35 bg-amber-500/15 text-amber-300";
  }
  if (verdict === "DATACENTER_TRAFFIC") {
    return "border-indigo-500/35 bg-indigo-500/15 text-indigo-300";
  }
  if (score < 35 || verdict === "LIKELY_FAKE_BOT") {
    return "border-rose-500/35 bg-rose-500/15 text-rose-300";
  }
  return "border-slate-700 bg-slate-800 text-slate-300";
}

function ipTypeBadge(v: VisitRecord) {
  if (v.is_tor) return { label: "TOR", cls: "border-rose-500/40 bg-rose-500/15 text-rose-300" };
  if (v.is_vpn) return { label: "VPN", cls: "border-amber-500/40 bg-amber-500/15 text-amber-300" };
  if (v.is_proxy) return { label: "PROXY", cls: "border-orange-500/40 bg-orange-500/15 text-orange-300" };
  if (v.is_datacenter) return { label: "DATACENTER", cls: "border-indigo-500/40 bg-indigo-500/15 text-indigo-300" };
  if (v.is_mobile_carrier) return { label: "MOBILE ISP", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" };
  if (v.is_residential) return { label: "RESIDENTIAL", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" };
  return { label: v.ip_type.toUpperCase(), cls: "border-slate-700 bg-slate-800 text-slate-300" };
}

function tzBadge(v: VisitRecord) {
  if (v.tz_match_status === "exact_match") {
    return { label: "EXACT MATCH", cls: "text-emerald-300 bg-emerald-500/10 border-emerald-500/30" };
  }
  if (v.tz_match_status === "offset_match") {
    return { label: "OFFSET MATCH", cls: "text-sky-300 bg-sky-500/10 border-sky-500/30" };
  }
  if (v.tz_match_status === "mismatch") {
    const hrs = v.tz_diff_minutes ? `${(v.tz_diff_minutes / 60).toFixed(1).replace(/\.0$/, "")}h diff` : "Mismatch";
    return { label: `MISMATCH (${hrs})`, cls: "text-rose-300 bg-rose-500/15 border-rose-500/35" };
  }
  return { label: "MISSING", cls: "text-slate-400 bg-slate-800 border-slate-700" };
}

export function AdminDashboard({ initialAuthenticated }: { initialAuthenticated: boolean }) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [topWebsites, setTopWebsites] = useState<TopWebsite[]>([]);
  const [topCountries, setTopCountries] = useState<TopCountry[]>([]);
  const [topReferrers, setTopReferrers] = useState<TopReferrer[]>([]);
  const [pathBreakdown, setPathBreakdown] = useState<PathAnalyticsRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<VisitRecord | null>(null);

  const [verdictFilter, setVerdictFilter] = useState("ALL");
  const [ipTypeFilter, setIpTypeFilter] = useState("ALL");
  const [tzFilter, setTzFilter] = useState("ALL");
  const [countryFilter, setCountryFilter] = useState("ALL");
  const [pathFilter, setPathFilter] = useState("ALL");
  const [routeDecisionFilter, setRouteDecisionFilter] = useState("ALL");
  const [visibilityFilter, setVisibilityFilter] = useState("ALL");
  const [redirectStatusFilter, setRedirectStatusFilter] = useState("ALL");
  const [referrerFilter, setReferrerFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    totalFiltered: 0,
    limit: 50,
    offset: 0,
    page: 1,
    totalPages: 1,
  });
  const [deleteIpInput, setDeleteIpInput] = useState("");
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(30);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [origin, setOrigin] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      try {
        const saved = window.localStorage.getItem("ptg_admin_auto_refresh_sec");
        if (saved !== null) {
          const parsed = Number(saved);
          if ([0, 15, 30, 60].includes(parsed)) {
            setAutoRefreshSec(parsed);
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  // Host of the current site, used to detect self-referrals without a hardcoded domain.
  const selfHost = useMemo(() => {
    try {
      return origin ? new URL(origin).hostname : "";
    } catch {
      return "";
    }
  }, [origin]);

  const popadsTemplateUrl = useMemo(() => {
    // Domain-agnostic: use whatever host the admin is served from.
    const base = origin || "";
    return `${base}/?utm_source=popads&website_id=[WEBSITEID]&bid=[BID]&quality=[QUALITY]&country=[COUNTRY]&category=[CATEGORY]&campaign=[CAMPAIGNID]`;
  }, [origin]);

  const fetchVisits = useCallback(async () => {
    if (!authenticated) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        verdict: verdictFilter,
        ipType: ipTypeFilter,
        tzStatus: tzFilter,
        country: countryFilter,
        pathFilter,
        routeDecision: routeDecisionFilter,
        visibility: visibilityFilter,
        redirectStatus: redirectStatusFilter,
        referrerFilter,
        search,
        limit: "50",
        page: String(page),
      });
      const res = await fetch(`/api/admin/visits?${params.toString()}`, { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) {
        setActionToast(`Failed to load visits (HTTP ${res.status}). Retrying may help.`);
        window.setTimeout(() => setActionToast(null), 4000);
        return;
      }
      const data = (await res.json()) as {
        visits?: VisitRecord[];
        pagination?: PaginationMeta;
        stats?: StatsSummary;
        topWebsites?: TopWebsite[];
        topCountries?: TopCountry[];
        topReferrers?: TopReferrer[];
        pathBreakdown?: PathAnalyticsRow[];
      };
      setVisits(data.visits ?? []);
      if (data.pagination) setPagination(data.pagination);
      setStats(data.stats ?? null);
      setTopWebsites(data.topWebsites ?? []);
      setTopCountries(data.topCountries ?? []);
      setTopReferrers(data.topReferrers ?? []);
      setPathBreakdown(data.pathBreakdown ?? []);
      setRefreshTick((t) => t + 1);
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    verdictFilter,
    ipTypeFilter,
    tzFilter,
    countryFilter,
    pathFilter,
    routeDecisionFilter,
    visibilityFilter,
    redirectStatusFilter,
    referrerFilter,
    search,
    page,
  ]);

  useEffect(() => {
    if (authenticated) void fetchVisits();
  }, [authenticated, fetchVisits]);

  useEffect(() => {
    if (!authenticated || autoRefreshSec <= 0) return;
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void fetchVisits();
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [authenticated, autoRefreshSec, fetchVisits]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        setAuthError("Invalid admin password.");
        return;
      }
      setPassword("");
      setAuthenticated(true);
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setVisits([]);
    setStats(null);
  };

  const handleClearAll = async () => {
    if (!window.confirm("Delete ALL recorded visit logs from D1 database?")) return;
    const res = await fetch("/api/admin/visits?clear=all", { method: "DELETE" });
    const data = (await res.json().catch(() => ({}))) as { deletedCount?: number };
    setPage(1);
    setActionToast(`Cleared ${data.deletedCount ?? "all"} visit log(s).`);
    window.setTimeout(() => setActionToast(null), 2600);
    void fetchVisits();
  };

  const handleDeleteByIp = async (targetIp: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const ip = targetIp.trim();
    if (!ip) return;
    if (!window.confirm(`Delete all visit logs for IP "${ip}"?`)) return;
    const res = await fetch(`/api/admin/visits?ip=${encodeURIComponent(ip)}`, { method: "DELETE" });
    const data = (await res.json().catch(() => ({}))) as { deletedCount?: number };
    if (selectedVisit?.ip_address === ip) setSelectedVisit(null);
    setDeleteIpInput("");
    setPage(1);
    setActionToast(`Deleted ${data.deletedCount ?? 0} log(s) for IP ${ip}.`);
    window.setTimeout(() => setActionToast(null), 2600);
    void fetchVisits();
  };

  const handleDeleteOne = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetch(`/api/admin/visits?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (selectedVisit?.id === id) setSelectedVisit(null);
    void fetchVisits();
  };

  const copyPopAdsUrl = async () => {
    try {
      await navigator.clipboard.writeText(popadsTemplateUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {}
  };

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl">
          <div className="mb-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
              PopAds Traffic Guard
            </span>
            <h1 className="mt-3 text-2xl font-bold text-white">Admin Analytics Login</h1>
            <p className="mt-1 text-sm text-slate-400">
              Enter your admin password to inspect real-time visitor fingerprints, IP classification, and trust scores.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-300">
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoFocus
                placeholder="Enter ADMIN_PASSWORD"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-500"
              />
            </div>

            {authError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {authLoading ? "Signing in..." : "Open Traffic Dashboard"}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-800 pt-4 text-center">
            <a href="/" className="text-xs text-slate-400 hover:text-white">
              ← Back to Static Landing Page
            </a>
          </div>
        </div>
      </main>
    );
  }

  const realPct = stats && stats.total > 0 ? Math.round((stats.realHuman / stats.total) * 100) : 0;
  const dcVpnPct =
    stats && stats.total > 0
      ? Math.round(((stats.datacenterIps + stats.vpnProxyIps) / stats.total) * 100)
      : 0;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 px-5 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
              <h1 className="text-lg font-bold text-white">PopAds Traffic Guard — Admin</h1>
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
                Cloudflare D1 Live
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Full browser & hardware fingerprint • Real vs Fake/Bot scoring • Datacenter vs Residential IP • Timezone verification
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={autoRefreshSec}
              onChange={(e) => {
                const next = Number(e.target.value);
                setAutoRefreshSec(next);
                try {
                  window.localStorage.setItem("ptg_admin_auto_refresh_sec", String(next));
                } catch {
                  // ignore storage errors
                }
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
              title="Auto refresh interval"
            >
              <option value={15}>Auto: 15s</option>
              <option value={30}>Auto: 30s</option>
              <option value={60}>Auto: 60s</option>
              <option value={0}>Auto: Off</option>
            </select>

            <button
              onClick={() => void fetchVisits()}
              disabled={loading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>

            <a
              href={`/api/admin/visits?export=csv&verdict=${verdictFilter}&ipType=${ipTypeFilter}&tzStatus=${tzFilter}&country=${countryFilter}&pathFilter=${encodeURIComponent(pathFilter)}&routeDecision=${routeDecisionFilter}&search=${encodeURIComponent(search)}`}
              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25"
            >
              Export CSV
            </a>

            <button
              onClick={handleClearAll}
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              Clear Logs
            </button>

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              Logout
            </button>
          </div>
        </header>

        {/* PopAds Campaign URL Helper */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  PopAds Landing URL Template (Macros Ready)
                </span>
              </div>
              <p className="mt-1 truncate rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-300">
                {popadsTemplateUrl}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={copyPopAdsUrl}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
              >
                {copiedUrl ? "Copied ✓" : "Copy Template"}
              </button>
              <a
                href="/?utm_source=test&website_id=demo_zone_101&bid=0.0012&quality=8"
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Simulate Visit ↗
              </a>
            </div>
          </div>
        </section>

        {/* Human Redirect & Short Link Manager */}
        <RedirectManager origin={origin} refreshTick={refreshTick} />

        {/* Blog Categories, Posts & Smartlink Buttons CMS */}
        <BlogManager origin={origin} refreshTick={refreshTick} />

        {/* Home portal: adult-friendly link directory + Adsterra popunder code */}
        <PortalManager />

        {/* Custom <head> Scripts & Ad Verification (PopAds / Adsterra / Monetag) */}
        <HeaderScriptsManager />

        {/* KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <p className="text-xs text-slate-400">Total Visits</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">{stats?.total ?? 0}</p>
            <p className="mt-1 text-xs text-slate-400">
              {stats?.uniqueFingerprints ?? 0} unique devices • {stats?.uniqueIps ?? 0} IPs
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <p className="text-xs text-emerald-300/80">Real Human Traffic</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">
              {stats?.realHuman ?? 0} <span className="text-sm font-normal">({realPct}%)</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Avg Trust Score: <span className="font-mono text-white">{stats?.avgTrustScore ?? 0}/100</span>
            </p>
          </div>

          <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-4">
            <p className="text-xs text-sky-300/80">Residential / Mobile IPs</p>
            <p className="mt-1 font-mono text-2xl font-bold text-sky-300">
              {stats?.residentialIps ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Datacenter: {stats?.datacenterIps ?? 0} • VPN/Proxy: {stats?.vpnProxyIps ?? 0} ({dcVpnPct}%)
            </p>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
            <p className="text-xs text-amber-300/80">Timezone Mismatches</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-300">
              {stats?.tzMismatch ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Matched TZ: <span className="font-mono text-white">{stats?.tzMatch ?? 0}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-4">
            <p className="text-xs text-rose-300/80">Fake / Bot / Suspicious</p>
            <p className="mt-1 font-mono text-2xl font-bold text-rose-400">
              {(stats?.fakeBot ?? 0) + (stats?.suspicious ?? 0) + (stats?.datacenterVerdict ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Bots: {stats?.fakeBot ?? 0} • DC: {stats?.datacenterVerdict ?? 0} • Susp: {stats?.suspicious ?? 0}
            </p>
          </div>
        </section>

        {/* Redirect Delivery & Visibility Breakdown */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Human Redirect Delivery &amp; Visibility (Foreground vs Popunder)
            </h2>
            {(visibilityFilter !== "ALL" || redirectStatusFilter !== "ALL") && (
              <button
                onClick={() => {
                  setPage(1);
                  setVisibilityFilter("ALL");
                  setRedirectStatusFilter("ALL");
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                Clear Delivery Filter ✕
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setVisibilityFilter("visible");
                setRedirectStatusFilter("navigated");
              }}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-left transition hover:border-emerald-400"
            >
              <p className="text-[11px] text-emerald-300">Visible (Foreground) Navigated</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
                {stats?.visibleNavigated ?? 0}
              </p>
              <p className="text-[10px] text-slate-400">User saw tab &amp; left for offer</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setVisibilityFilter("hidden");
                setRedirectStatusFilter("navigated");
              }}
              className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-left transition hover:border-indigo-400"
            >
              <p className="text-[11px] text-indigo-300">Hidden (Popunder) Navigated</p>
              <p className="mt-1 font-mono text-xl font-bold text-indigo-300">
                {stats?.hiddenNavigated ?? 0}
              </p>
              <p className="text-[10px] text-slate-400">Background tab navigated</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setVisibilityFilter("ALL");
                setRedirectStatusFilter("sent");
              }}
              className="rounded-xl border border-slate-700 bg-slate-900/70 p-3 text-left transition hover:border-slate-500"
            >
              <p className="text-[11px] text-slate-300">Sent (Unconfirmed)</p>
              <p className="mt-1 font-mono text-xl font-bold text-white">
                {stats?.humanSentUnconfirmed ?? 0}
              </p>
              <p className="text-[10px] text-slate-400">No pagehide beacon received</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setVisibilityFilter("hidden");
                setRedirectStatusFilter("closed_before_visible");
              }}
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-left transition hover:border-amber-400"
            >
              <p className="text-[11px] text-amber-300">Closed Hidden / Stalled</p>
              <p className="mt-1 font-mono text-xl font-bold text-amber-300">
                {stats?.humanClosedOrStalled ?? 0}
              </p>
              <p className="text-[10px] text-slate-400">Closed before visible or blocked</p>
            </button>

            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
              <p className="text-[11px] text-cyan-300">Avg Confirm Time</p>
              <p className="mt-1 font-mono text-xl font-bold text-cyan-300">
                {stats?.avgRedirectMs ? `${(stats.avgRedirectMs / 1000).toFixed(2)}s` : "—"}
              </p>
              <p className="text-[10px] text-slate-400">
                {stats?.avgRedirectMs ? `${stats.avgRedirectMs} ms` : "Waiting for confirmed hits"}
              </p>
            </div>
          </div>
        </section>

        {/* Specific URL / Path, Zone & Country Breakdown */}
        {(pathBreakdown.length > 0 || topWebsites.length > 0 || topCountries.length > 0) && (
          <section className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  Specific URL / Post Traffic Logs
                </h2>
                <span className="text-[11px] text-slate-500">Click URL to filter</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="pb-2">URL Path</th>
                      <th className="pb-2 text-right">Hits</th>
                      <th className="pb-2 text-right">Human</th>
                      <th className="pb-2 text-right">24h</th>
                      <th className="pb-2 text-right">Bot/DC</th>
                      <th className="pb-2 text-right">Avg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {pathBreakdown.map((p) => (
                      <tr
                        key={p.path}
                        onClick={() => {
                          setPage(1);
                          setPathFilter(pathFilter === p.path ? "ALL" : p.path);
                        }}
                        className={`cursor-pointer transition ${
                          pathFilter === p.path ? "bg-sky-500/20" : "hover:bg-slate-800/50"
                        }`}
                      >
                        <td className="py-1.5 font-mono text-sky-300">{p.path}</td>
                        <td className="py-1.5 text-right font-mono">{p.total}</td>
                        <td className="py-1.5 text-right font-mono text-emerald-400">{p.real_human}</td>
                        <td className="py-1.5 text-right font-mono text-amber-300">{p.repeat_24h}</td>
                        <td className="py-1.5 text-right font-mono text-rose-400">{p.bots_or_dc}</td>
                        <td className="py-1.5 text-right font-mono font-semibold text-white">{p.avg_score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                PopAds Website ID Quality Breakdown
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="pb-2">Website ID</th>
                      <th className="pb-2 text-right">Hits</th>
                      <th className="pb-2 text-right">Human</th>
                      <th className="pb-2 text-right">Bot</th>
                      <th className="pb-2 text-right">Human %</th>
                      <th className="pb-2 text-right">DC/VPN</th>
                      <th className="pb-2 text-right">Avg Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {topWebsites.map((w) => {
                      const pct = typeof w.human_pct === "number" ? w.human_pct : 0;
                      return (
                        <tr key={w.website_id}>
                          <td className="py-1.5 font-mono text-slate-200">{w.website_id}</td>
                          <td className="py-1.5 text-right font-mono">{w.total}</td>
                          <td className="py-1.5 text-right font-mono text-emerald-400">{w.real_human}</td>
                          <td className="py-1.5 text-right font-mono text-rose-300">{w.bot ?? 0}</td>
                          <td
                            className={`py-1.5 text-right font-mono font-semibold ${
                              pct >= 60 ? "text-emerald-400" : pct >= 30 ? "text-amber-300" : "text-rose-400"
                            }`}
                          >
                            {pct}%
                          </td>
                          <td className="py-1.5 text-right font-mono text-amber-300">{w.dc_vpn}</td>
                          <td className="py-1.5 text-right font-mono font-semibold text-white">{w.avg_score}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Top Countries by Traffic & Avg Trust Score
              </h2>
              <div className="flex flex-wrap gap-2">
                {topCountries.map((c) => (
                  <button
                    key={c.country}
                    onClick={() => {
                      setPage(1);
                      setCountryFilter(countryFilter === c.country ? "ALL" : c.country);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      countryFilter === c.country
                        ? "border-sky-500 bg-sky-500/20 text-white"
                        : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="font-semibold text-white">{c.country}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {c.total} hits • {c.avg_score} avg
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Referring Websites / Traffic Sources */}
        {topReferrers.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Referring Websites (Traffic Source Domains — Click to Filter)
              </h2>
              {referrerFilter !== "ALL" && (
                <button
                  onClick={() => {
                    setPage(1);
                    setReferrerFilter("ALL");
                  }}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/25"
                >
                  Clear Website Filter ✕
                </button>
              )}
            </div>
            <div className="max-h-64 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="pb-2">Referring Website / URL</th>
                    <th className="pb-2 text-right">Hits</th>
                    <th className="pb-2 text-right">Human</th>
                    <th className="pb-2 text-right">Visible Nav</th>
                    <th className="pb-2 text-right">DC/VPN</th>
                    <th className="pb-2 text-right">Avg Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {topReferrers.map((r) => {
                    const label = formatReferrerHost(r.referrer, selfHost) ?? r.referrer;
                    const active = referrerFilter === r.referrer;
                    return (
                      <tr
                        key={r.referrer}
                        onClick={() => {
                          setPage(1);
                          setReferrerFilter(active ? "ALL" : r.referrer);
                        }}
                        className={`cursor-pointer transition ${
                          active ? "bg-cyan-500/15" : "hover:bg-slate-800/50"
                        }`}
                      >
                        <td className="max-w-[320px] truncate py-1.5 font-mono text-cyan-200" title={r.referrer}>
                          {label}
                        </td>
                        <td className="py-1.5 text-right font-mono font-semibold text-white">{r.total}</td>
                        <td className="py-1.5 text-right font-mono text-emerald-400">{r.real_human}</td>
                        <td className="py-1.5 text-right font-mono text-sky-300">{r.visible_navigated}</td>
                        <td className="py-1.5 text-right font-mono text-amber-300">{r.dc_vpn}</td>
                        <td className="py-1.5 text-right font-mono text-white">{r.avg_score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {actionToast && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            {actionToast}
          </div>
        )}

        {/* Filter & Log Deletion Bar */}
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search IP, ASN org, referrer website, fingerprint, website_id, /r/slug, UA..."
            className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white outline-none focus:border-sky-500"
          />

          <select
            value={verdictFilter}
            onChange={(e) => {
              setPage(1);
              setVerdictFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All Verdicts</option>
            <option value="REAL_HUMAN">Real Human</option>
            <option value="SUSPICIOUS">Suspicious</option>
            <option value="DATACENTER_TRAFFIC">Datacenter Traffic</option>
            <option value="LIKELY_FAKE_BOT">Likely Fake / Bot</option>
          </select>

          <select
            value={ipTypeFilter}
            onChange={(e) => {
              setPage(1);
              setIpTypeFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All IP Types</option>
            <option value="RESIDENTIAL_OR_MOBILE">Residential + Mobile</option>
            <option value="DATACENTER_OR_VPN">Datacenter + VPN + Proxy</option>
            <option value="residential">Residential Only</option>
            <option value="mobile">Mobile Carrier Only</option>
            <option value="datacenter">Datacenter Only</option>
            <option value="vpn">VPN Only</option>
            <option value="proxy">Proxy Only</option>
          </select>

          <select
            value={tzFilter}
            onChange={(e) => {
              setPage(1);
              setTzFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All Timezones</option>
            <option value="exact_match">Exact TZ Match</option>
            <option value="offset_match">Offset Match</option>
            <option value="mismatch">TZ Mismatch Only</option>
          </select>

          <select
            value={routeDecisionFilter}
            onChange={(e) => {
              setPage(1);
              setRouteDecisionFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All Rules</option>
            <option value="human_primary">Main Human Redirect</option>
            <option value="shortlink_human">Short Link Human</option>
            <option value="repeat_24h_rule">24h Repeat Rule</option>
            <option value="bot_fallback_rule">Bot Fallback Rule</option>
            <option value="passive_blog">Blog Read (No Redirect)</option>
            <option value="lander_entry">Lander View (Pre-Click)</option>
            <option value="blocked_stay">Blocked (Stayed)</option>
          </select>

          <select
            value={visibilityFilter}
            onChange={(e) => {
              setPage(1);
              setVisibilityFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All Visibility</option>
            <option value="visible">Visible (Foreground)</option>
            <option value="hidden">Hidden (Popunder)</option>
          </select>

          <select
            value={redirectStatusFilter}
            onChange={(e) => {
              setPage(1);
              setRedirectStatusFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value="ALL">All Redirect Status</option>
            <option value="navigated">Confirmed Navigated</option>
            <option value="clicked_fallback">Clicked Fallback</option>
            <option value="sent">Sent (Unconfirmed)</option>
            <option value="waiting_visible">Waiting Tab</option>
            <option value="closed_before_visible">Closed Hidden</option>
            <option value="blocked_or_stalled">Blocked / Stalled</option>
          </select>

          {pathFilter !== "ALL" && (
            <button
              onClick={() => {
                setPage(1);
                setPathFilter("ALL");
              }}
              className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 font-mono text-xs text-sky-300"
            >
              URL: {pathFilter} ✕
            </button>
          )}

          {referrerFilter !== "ALL" && (
            <button
              onClick={() => {
                setPage(1);
                setReferrerFilter("ALL");
              }}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 font-mono text-xs text-cyan-200"
            >
              Site: {formatReferrerHost(referrerFilter, selfHost) ?? referrerFilter} ✕
            </button>
          )}

          {countryFilter !== "ALL" && (
            <button
              onClick={() => {
                setPage(1);
                setCountryFilter("ALL");
              }}
              className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs text-sky-300"
            >
              Country: {countryFilter} ✕
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={deleteIpInput}
              onChange={(e) => setDeleteIpInput(e.target.value)}
              placeholder="IP to delete..."
              className="w-36 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-rose-500"
            />
            <button
              type="button"
              disabled={!deleteIpInput.trim()}
              onClick={() => void handleDeleteByIp(deleteIpInput)}
              className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
            >
              Delete IP Logs
            </button>
          </div>
        </section>

        {/* Visitor Logs Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/40">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Score & Verdict</th>
                  <th className="px-4 py-3">IP & Network Type</th>
                  <th className="px-4 py-3">Timezone Check</th>
                  <th className="px-4 py-3">Device & Hardware</th>
                  <th className="px-4 py-3">Fingerprint</th>
                  <th className="px-4 py-3">Source / PopAds</th>
                  <th className="px-4 py-3">Behavior</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {visits.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-400">
                      No visits recorded matching current filters. Click{" "}
                      <span className="font-semibold text-emerald-400">Simulate Visit ↗</span> above or send traffic to{" "}
                      <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">/</code>.
                    </td>
                  </tr>
                ) : (
                  visits.map((v) => {
                    const ipBadge = ipTypeBadge(v);
                    const tz = tzBadge(v);
                    return (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedVisit(v)}
                        className="cursor-pointer transition hover:bg-slate-800/45"
                      >
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <div className="font-medium text-white">{formatTimeAgo(v.created_at)}</div>
                          <div className="text-[11px] text-slate-500">
                            {new Date(v.created_at).toLocaleTimeString()}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-xs font-bold ${verdictBadge(
                                v.verdict,
                                v.trust_score
                              )}`}
                            >
                              {v.trust_score}
                            </span>
                            <span className="font-semibold text-slate-200">{v.verdict}</span>
                          </div>
                          <p className="mt-1 max-w-[210px] truncate text-[11px] text-slate-400" title={v.verdict_summary ?? ""}>
                            {v.verdict_summary}
                          </p>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-white">{v.ip_address}</span>
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${ipBadge.cls}`}>
                              {ipBadge.label}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400">
                            {[v.cf_country, v.cf_city].filter(Boolean).join(", ") || "Unknown geo"} •{" "}
                            {v.cf_asn ? `AS${v.cf_asn}` : "No ASN"}
                          </div>
                          <div className="max-w-[200px] truncate text-[11px] text-slate-500" title={v.ip_provider_name ?? v.cf_as_org ?? ""}>
                            {v.ip_provider_name || v.cf_as_org || "—"}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tz.cls}`}>
                            {tz.label}
                          </span>
                          <div className="mt-1 font-mono text-[11px] text-slate-300">
                            IP: {v.cf_timezone || "—"}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            JS: {v.browser_timezone || "—"}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-slate-200">
                            {v.os_name || "?"} • {v.browser_name || "?"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {v.device_type} • {v.screen_resolution || "—"}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {Boolean(v.is_webdriver) && (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                                WebDriver
                              </span>
                            )}
                            {Boolean(v.is_headless) && (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                                Headless
                              </span>
                            )}
                            {Boolean(v.is_webview) && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                WebView
                              </span>
                            )}
                            {Boolean(v.canvas_noise_detected) && (
                              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">
                                Canvas Noise
                              </span>
                            )}
                            {Boolean(v.webrtc_ip_mismatch) && (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                                WebRTC Leak
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top font-mono">
                          <div className="text-[11px] text-sky-300">
                            {v.fingerprint_hash ? v.fingerprint_hash.slice(0, 12) : "—"}
                          </div>
                          {(v.repeat_fingerprint_count ?? 1) > 1 && (
                            <span className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              {v.repeat_fingerprint_count}x same device
                            </span>
                          )}
                          {(v.repeat_ip_count ?? 1) > 1 && (
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {v.repeat_ip_count}x same IP
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="font-mono text-[11px] font-semibold text-sky-300">
                            {v.path || "/"}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {v.popads_website_id ? `site:${v.popads_website_id}` : v.utm_source || "direct"}
                          </div>
                          {formatReferrerHost(v.referrer, selfHost) && (
                            <div
                              className="mt-0.5 max-w-[180px] truncate font-mono text-[10px] text-cyan-300"
                              title={v.referrer || undefined}
                            >
                              from: {formatReferrerHost(v.referrer, selfHost)}
                            </div>
                          )}
                          {v.redirect_slug && (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-300">
                              /r/{v.redirect_slug}
                            </div>
                          )}
                          {v.route_decision === "repeat_24h_rule" && (
                            <span className="mt-1 inline-block rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              24H REPEAT → {v.redirected_to || "STAY"}
                            </span>
                          )}
                          {v.route_decision === "bot_fallback_rule" && (
                            <span className="mt-1 inline-block rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                              BOT FALLBACK ↗
                            </span>
                          )}
                          {v.route_decision === "passive_blog" && (
                            <span className="mt-1 inline-block rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                              BLOG READ
                            </span>
                          )}
                          {v.route_decision === "lander_entry" && (
                            <span className="mt-1 inline-block rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                              LANDER VIEW
                            </span>
                          )}
                          {v.redirected_to &&
                            v.route_decision !== "repeat_24h_rule" &&
                            v.route_decision !== "bot_fallback_rule" && (
                              <span className="mt-1 inline-block rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                REDIRECTED ↗
                              </span>
                            )}
                          {v.redirect_status && (
                            <span
                              className={`mt-1 ml-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                v.redirect_status === "navigated" || v.redirect_status === "clicked_fallback"
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                  : v.redirect_status === "waiting_visible"
                                    ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                    : v.redirect_status === "closed_before_visible"
                                      ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                                      : v.redirect_status === "blocked_or_stalled"
                                        ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                                        : "border-slate-700 bg-slate-800/80 text-slate-400"
                              }`}
                            >
                              {v.redirect_status === "navigated"
                                ? "CONFIRMED ✓"
                                : v.redirect_status === "clicked_fallback"
                                  ? "CLICKED ✓"
                                  : v.redirect_status === "waiting_visible"
                                    ? "WAITING TAB"
                                    : v.redirect_status === "closed_before_visible"
                                      ? "CLOSED HIDDEN"
                                      : v.redirect_status === "blocked_or_stalled"
                                        ? "BLOCKED / STALLED"
                                        : "SENT"}
                            </span>
                          )}
                          {v.popads_bid && (
                            <div className="font-mono text-[11px] text-slate-400">bid:{v.popads_bid}</div>
                          )}
                          {v.popads_quality && (
                            <div className="font-mono text-[11px] text-slate-400">qual:{v.popads_quality}</div>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-[11px] text-slate-300">
                          <div>{(v.dwell_ms / 1000).toFixed(1)}s stay</div>
                          {v.redirect_confirmed_at && v.redirect_confirmed_at > v.created_at && (
                            <div className="text-[10px] text-cyan-300">
                              nav: {((v.redirect_confirmed_at - v.created_at) / 1000).toFixed(2)}s
                            </div>
                          )}
                          <div className="mt-0.5">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                v.visibility_state === "hidden"
                                  ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-300"
                                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              }`}
                            >
                              {v.visibility_state === "hidden" ? "HIDDEN (POPUNDER)" : "VISIBLE"}
                            </span>
                          </div>
                          <div className="mt-0.5 text-slate-400">
                            M:{v.mouse_moves} C:{v.clicks} S:{v.scroll_depth}%
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedVisit(v);
                              }}
                              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-white hover:bg-slate-700"
                            >
                              Inspect
                            </button>
                            <button
                              onClick={(e) => void handleDeleteByIp(v.ip_address, e)}
                              className="rounded-md border border-slate-800 px-2 py-1 text-[11px] text-amber-300 hover:border-amber-500/40 hover:bg-amber-500/10"
                              title={`Delete all logs for IP ${v.ip_address}`}
                            >
                              Del IP
                            </button>
                            <button
                              onClick={(e) => handleDeleteOne(v.id, e)}
                              className="rounded-md border border-slate-800 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                              title="Delete visit"
                            >
                              ✕
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 50 Rows / Page Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
            <div>
              Showing{" "}
              <span className="font-mono text-white">
                {pagination.totalFiltered === 0 ? 0 : pagination.offset + 1}
              </span>
              –
              <span className="font-mono text-white">
                {Math.min(pagination.offset + visits.length, pagination.totalFiltered)}
              </span>{" "}
              of <span className="font-mono text-white">{pagination.totalFiltered}</span> matching visits (50/page)
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                ← Prev
              </button>
              <span className="font-mono text-slate-200">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        </section>
      </div>

      {selectedVisit && (
        <VisitDetailModal visit={selectedVisit} onClose={() => setSelectedVisit(null)} />
      )}
    </main>
  );
}
