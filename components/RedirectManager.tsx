"use client";

import { useCallback, useEffect, useState } from "react";
import type { BlogPost, LinkFunnelMode, RedirectLink, RedirectSettings } from "@/lib/types";
import { LinkStatsModal } from "./LinkStatsModal";

interface LinkDraft {
  id: string | null;
  label: string;
  customSlug: string;
  blogPostSlug: string;
  funnelMode: LinkFunnelMode;
  targetUrl: string;
  targetUrlUs: string;
  targetUrlUk: string;
  targetUrlCa: string;
  targetUrlAu: string;
  botFallbackUrl: string;
  repeat24hEnabled: boolean;
  repeat24hLimit: number;
  repeat24hUrl: string;
  minTrustScore: number;
  requireRealHuman: boolean;
  stripIncomingParams: boolean;
  customTagParams: string;
  redirectEnabled: boolean;
}

function emptyDraft(defaultPostSlug = "top-ai"): LinkDraft {
  return {
    id: null,
    label: "",
    customSlug: "",
    blogPostSlug: defaultPostSlug,
    funnelMode: "direct_clean",
    targetUrl: "",
    targetUrlUs: "",
    targetUrlUk: "",
    targetUrlCa: "",
    targetUrlAu: "",
    botFallbackUrl: "/blog",
    repeat24hEnabled: true,
    repeat24hLimit: 1,
    repeat24hUrl: "/blog",
    minTrustScore: 70,
    requireRealHuman: true,
    stripIncomingParams: true,
    customTagParams: "",
    redirectEnabled: true,
  };
}

function draftFromLink(link: RedirectLink): LinkDraft {
  return {
    id: link.id,
    label: link.label ?? "",
    customSlug: link.slug,
    blogPostSlug: link.blog_post_slug || "top-ai",
    funnelMode:
      link.funnel_mode === "direct_clean" || link.funnel_mode === "ad1_lander"
        ? link.funnel_mode
        : "blog_prelander",
    targetUrl: link.target_url ?? "",
    targetUrlUs: link.target_url_us ?? "",
    targetUrlUk: link.target_url_uk ?? "",
    targetUrlCa: link.target_url_ca ?? "",
    targetUrlAu: link.target_url_au ?? "",
    botFallbackUrl: link.bot_fallback_url ?? "/blog",
    repeat24hEnabled: link.repeat_24h_enabled === 1,
    repeat24hLimit: Math.max(1, Number(link.repeat_24h_limit ?? 1)),
    repeat24hUrl: link.repeat_24h_url ?? "/blog",
    minTrustScore: link.min_trust_score ?? 70,
    requireRealHuman: link.require_real_human === 1,
    stripIncomingParams: link.strip_incoming_params === 1,
    customTagParams: link.custom_tag_params ?? "",
    redirectEnabled: link.redirect_enabled === 1,
  };
}

export function RedirectManager({
  origin,
  refreshTick = 0,
}: {
  origin: string;
  refreshTick?: number;
}) {
  const [settings, setSettings] = useState<RedirectSettings>({
    globalEnabled: false,
    mainRedirectEnabled: false,
    mainTargetUrl: "",
    minTrustScore: 70,
    requireRealHuman: true,
    preserveQueryParams: false,
    rootGateMode: "params_only",
    botFallbackUrl: "/blog",
    repeat24hEnabled: true,
    repeat24hLimit: 1,
    repeat24hUrl: "/blog",
    stripIncomingParams: true,
    customTagParams: "",
    cfOnlyMode: true,
    portalConfig: {
      heading: "18+ Adult Inventory",
      description: "",
      links: [],
      adCode: "",
      showAgeNotice: true,
    },
    updatedAt: 0,
  });
  const [links, setLinks] = useState<RedirectLink[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [showRootSettings, setShowRootSettings] = useState(false);

  const [draft, setDraft] = useState<LinkDraft>(() => emptyDraft("top-ai"));
  const [syncPostCta, setSyncPostCta] = useState(true);
  const [linkFormOpen, setLinkFormOpen] = useState(true);
  const [savingLink, setSavingLink] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statsSlug, setStatsSlug] = useState<string | null>(null);

  const fetchRedirects = useCallback(async (linksOnly = false) => {
    if (!linksOnly) setLoading(true);
    try {
      const [redRes, blogRes] = await Promise.all([
        fetch("/api/admin/redirects", { cache: "no-store" }),
        linksOnly ? Promise.resolve(null) : fetch("/api/admin/blog", { cache: "no-store" }),
      ]);
      if (redRes.ok) {
        const data = (await redRes.json()) as {
          settings: RedirectSettings;
          links: RedirectLink[];
        };
        if (!linksOnly && data.settings) setSettings(data.settings);
        if (data.links) setLinks(data.links);
      }
      if (blogRes && blogRes.ok) {
        const blogData = (await blogRes.json()) as { posts?: BlogPost[] };
        if (blogData.posts) setPosts(blogData.posts);
      }
    } finally {
      if (!linksOnly) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRedirects(false);
  }, [fetchRedirects]);

  useEffect(() => {
    if (refreshTick > 0) void fetchRedirects(true);
  }, [refreshTick, fetchRedirects]);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2800);
  };

  const saveSettings = async (patch: Partial<RedirectSettings>) => {
    setSaving(true);
    setErrorMsg(null);
    const merged = { ...settings, ...patch };
    setSettings(merged);
    try {
      const res = await fetch("/api/admin/redirects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(merged),
      });
      const data = (await res.json()) as { ok?: boolean; settings?: RedirectSettings; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Failed to save settings.");
        void fetchRedirects(false);
        return;
      }
      if (data.settings) setSettings(data.settings);
      showToast("Routing settings saved.");
    } catch {
      setErrorMsg("Network error saving settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavingLink(true);
    try {
      const isEditing = Boolean(draft.id);
      const res = await fetch("/api/admin/redirects", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: draft.id ?? undefined,
          label: draft.label,
          customSlug: isEditing ? undefined : draft.customSlug,
          slug: isEditing ? draft.customSlug : undefined,
          blogPostSlug: draft.blogPostSlug,
          funnelMode: draft.funnelMode,
          targetUrl: draft.targetUrl,
          targetUrlUs: draft.targetUrlUs,
          targetUrlUk: draft.targetUrlUk,
          targetUrlCa: draft.targetUrlCa,
          targetUrlAu: draft.targetUrlAu,
          botFallbackUrl: draft.botFallbackUrl,
          repeat24hEnabled: draft.repeat24hEnabled,
          repeat24hLimit: draft.repeat24hLimit,
          repeat24hUrl: draft.repeat24hUrl,
          minTrustScore: draft.minTrustScore,
          requireRealHuman: draft.requireRealHuman,
          stripIncomingParams: draft.stripIncomingParams,
          customTagParams: draft.customTagParams,
          redirectEnabled: draft.redirectEnabled,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; link?: RedirectLink; error?: string };
      if (!res.ok || !data.ok || !data.link) {
        setErrorMsg(data.error || "Could not save short redirect link.");
        return;
      }
      if (isEditing) {
        setLinks((prev) => prev.map((l) => (l.id === data.link!.id ? data.link! : l)));
        showToast(`Updated rules for /r/${data.link.slug}`);
      } else {
        setLinks((prev) => [data.link!, ...prev]);
        showToast(`Created campaign short link /r/${data.link.slug}`);
      }

      if (
        syncPostCta &&
        draft.funnelMode === "blog_prelander" &&
        /^https?:\/\//i.test(draft.targetUrl.trim())
      ) {
        const targetPost = posts.find((p) => p.slug === draft.blogPostSlug);
        if (targetPost) {
          let existingBtns: Array<Record<string, any>> = [];
          try {
            existingBtns = JSON.parse(targetPost.cta_buttons_json || "[]");
          } catch {}
          const updatedBtns =
            Array.isArray(existingBtns) && existingBtns.length > 0
              ? existingBtns.map((b, i) => (i === 0 ? { ...b, url: draft.targetUrl.trim() } : b))
              : [
                  {
                    label: draft.label.trim() || "Explore Featured Resource →",
                    url: draft.targetUrl.trim(),
                    style: "primary",
                    referrerMode: "origin",
                    appendSiteTag: true,
                  },
                ];
          await fetch("/api/admin/blog", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: targetPost.id, ctaButtons: updatedBtns }),
          });
        }
      }
      setDraft(emptyDraft(posts[0]?.slug || "top-ai"));
    } catch {
      setErrorMsg("Network error saving short link.");
    } finally {
      setSavingLink(false);
    }
  };

  const toggleLinkField = async (
    link: RedirectLink,
    field: "redirectEnabled" | "isActive",
    nextBool: boolean
  ) => {
    setLinks((prev) =>
      prev.map((l) => {
        if (l.id !== link.id) return l;
        return field === "redirectEnabled"
          ? { ...l, redirect_enabled: nextBool ? 1 : 0 }
          : { ...l, is_active: nextBool ? 1 : 0 };
      })
    );
    const res = await fetch("/api/admin/redirects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: link.id, [field]: nextBool }),
    });
    if (!res.ok) void fetchRedirects(true);
  };

  const handleDeleteLink = async (link: RedirectLink) => {
    if (!window.confirm(`Delete short link /r/${link.slug}?`)) return;
    await fetch(`/api/admin/redirects?id=${encodeURIComponent(link.id)}`, { method: "DELETE" });
    setLinks((prev) => prev.filter((l) => l.id !== link.id));
    if (draft.id === link.id) setDraft(emptyDraft(posts[0]?.slug || "top-ai"));
    showToast(`Deleted /r/${link.slug}`);
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {}
  };

  // Domain-agnostic: use whatever host the admin is served from.
  const base = origin || "";
  const postOptions =
    posts.length > 0
      ? posts
      : [{ slug: "top-ai", title: "Top AI Assistants (Default Post)" } as BlogPost];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-white">
            Per-Link Redirect Rules, Bot Fallback &amp; Parameter Stats
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveSettings({ globalEnabled: !settings.globalEnabled })}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              settings.globalEnabled
                ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/15 text-rose-300"
            }`}
          >
            Master Redirects: {settings.globalEnabled ? "ENABLED" : "DISABLED"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void saveSettings({ mainRedirectEnabled: !settings.mainRedirectEnabled })
            }
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              settings.mainRedirectEnabled
                ? "border-sky-500/40 bg-sky-500/20 text-sky-300"
                : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            Root (/) Redirect: {settings.mainRedirectEnabled ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveSettings({ cfOnlyMode: !settings.cfOnlyMode })}
            title="CF-only: use free Cloudflare ASN/country + fingerprint only, no ip-api calls"
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              settings.cfOnlyMode
                ? "border-fuchsia-500/40 bg-fuchsia-500/20 text-fuchsia-300"
                : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            IP Check: {settings.cfOnlyMode ? "CF-ONLY (Free)" : "ip-api ON"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRootSettings((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300 hover:text-white"
          >
            {showRootSettings ? "Hide Root (/) Defaults ▲" : "Root (/) Defaults ⚙"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300 hover:text-white"
          >
            {expanded ? "Hide Manager ▲" : `Manage Short Links (${links.length}) ▼`}
          </button>
        </div>
      </div>

      {!loading && !settings.globalEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-500/15 px-4 py-3 text-xs text-amber-200">
          <div>
            <span className="font-semibold text-amber-100">Master Redirects is DISABLED:</span> All{" "}
            <code className="rounded bg-slate-900 px-1 py-0.5">/r/&lt;slug&gt;</code> links currently
            show their normal assigned blog article without redirecting.
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveSettings({ globalEnabled: true })}
            className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {saving ? "Enabling..." : "Enable Master Redirects Now"}
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {expanded && (
        <div className="space-y-5 border-t border-slate-800 pt-4">
          {/* Optional Root (/) Settings Drawer */}
          {showRootSettings && (
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  Root Homepage (/) Fallback &amp; Smart Mode Settings
                </h3>
                <span className="text-[11px] text-slate-500">
                  Only applies to traffic hitting / directly (short links /r/* use their own rules below)
                </span>
              </div>
              <div className="grid gap-3 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-400">
                    Root (/) Primary Destination (/top-ai or https://...)
                  </label>
                  <input
                    type="text"
                    value={settings.mainTargetUrl}
                    onChange={(e) => setSettings((s) => ({ ...s, mainTargetUrl: e.target.value }))}
                    placeholder="/top-ai"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div className="lg:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-400">
                    Root (/) Trigger Mode
                  </label>
                  <select
                    value={settings.rootGateMode}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        rootGateMode: e.target.value === "always" ? "always" : "params_only",
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  >
                    <option value="params_only">Smart Mode (Blog on direct /, Gate on ?utm_source=...)</option>
                    <option value="always">Always Gate on /</option>
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-400">
                    Root Min Trust Score
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.minTrustScore}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, minTrustScore: Number(e.target.value || 0) }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] text-rose-300">Root Bot Fallback URL</label>
                  <input
                    type="text"
                    value={settings.botFallbackUrl}
                    onChange={(e) => setSettings((s) => ({ ...s, botFallbackUrl: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-amber-300">Root 24h Repeat URL</label>
                  <input
                    type="text"
                    value={settings.repeat24hUrl}
                    onChange={(e) => setSettings((s) => ({ ...s, repeat24hUrl: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-amber-300">Root Max Hits / IP / 24h</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={settings.repeat24hLimit}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        repeat24hLimit: Math.max(1, Number(e.target.value || 1)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-300">Root Website Tag Params</label>
                  <input
                    type="text"
                    value={settings.customTagParams}
                    onChange={(e) => setSettings((s) => ({ ...s, customTagParams: e.target.value }))}
                    placeholder="utm_source=apextech&ref={slug}"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.mainRedirectEnabled}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, mainRedirectEnabled: e.target.checked }))
                      }
                    />
                    Enable Root (/) Redirect
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.repeat24hEnabled}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, repeat24hEnabled: e.target.checked }))
                      }
                    />
                    Root 24h Repeat Rule
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.stripIncomingParams}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          stripIncomingParams: e.target.checked,
                          preserveQueryParams: !e.target.checked,
                        }))
                      }
                    />
                    Strip Ad Params
                  </label>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveSettings(settings)}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Save Root Settings
                </button>
              </div>
            </div>
          )}

          {/* Per-Link Create / Edit Rules Form */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-white">
                  {draft.id
                    ? `Editing Per-Link Rules for /r/${draft.customSlug}`
                    : "Create Campaign Short Link (With Dedicated Blog, Bot & 24h Rules)"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Every link owns its own Blog Post fallback, Bot URL, 24h Repeat URL, parameter stripping, and Enable/Disable toggle.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {draft.id && (
                  <button
                    type="button"
                    onClick={() => setDraft(emptyDraft(posts[0]?.slug || "top-ai"))}
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkFormOpen((v) => !v)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300"
                >
                  {linkFormOpen ? "Collapse Form ▲" : "+ Open Create Form ▼"}
                </button>
              </div>
            </div>

            {linkFormOpen && (
              <form onSubmit={handleSaveLink} className="space-y-3 border-t border-slate-800/80 pt-3">
                <div className="grid gap-3 lg:grid-cols-12">
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] text-slate-400">Campaign / Label</label>
                    <input
                      type="text"
                      value={draft.label}
                      onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                      placeholder="e.g. PopAds TopAI Monetag"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] text-slate-400">Short Slug (/r/...)</label>
                    <input
                      type="text"
                      value={draft.customSlug}
                      onChange={(e) => setDraft((d) => ({ ...d, customSlug: e.target.value }))}
                      placeholder="auto (6 chars)"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] text-sky-300">
                      Assigned Blog Post (Pre-Lander &amp; Disabled Page)
                    </label>
                    <select
                      value={draft.blogPostSlug}
                      onChange={(e) => setDraft((d) => ({ ...d, blogPostSlug: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                    >
                      {postOptions.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          /{p.slug} — {p.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-4">
                    <label className="block text-[11px] text-emerald-300">
                      Human Funnel Behavior (Always Homepage Referer)
                    </label>
                    <select
                      value={draft.funnelMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          funnelMode:
                            e.target.value === "direct_clean" || e.target.value === "ad1_lander"
                              ? e.target.value
                              : "blog_prelander",
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                    >
                      <option value="direct_clean">
                        Direct Clean Redirect (Human → Target URL, Ad Tags Stripped, Homepage Referer)
                      </option>
                      <option value="blog_prelander">
                        Single-Page Section Funnel (Human → /#{draft.blogPostSlug} → Clicks Real CTA)
                      </option>
                      <option value="ad1_lander">
                        Funnel Ad 1 — Light Lander (Human → /lander/{draft.customSlug} → Any Click → Target URL)
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-12">
                  <div className="lg:col-span-4">
                    <label className="block text-[11px] text-slate-400">
                      All Countries Target URL (Default Fallback){" "}
                      {draft.funnelMode === "direct_clean" || draft.funnelMode === "ad1_lander"
                        ? "* (Required)"
                        : "(Reference / Offer URL)"}
                    </label>
                    <input
                      type="text"
                      required={draft.funnelMode === "direct_clean" || draft.funnelMode === "ad1_lander"}
                      value={draft.targetUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, targetUrl: e.target.value }))}
                      placeholder="https://monetag-or-offer-url.com/..."
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                    />
                    {draft.funnelMode === "blog_prelander" && (
                      <p className="mt-1 text-[10px] text-amber-300/90">
                        2-Step sends humans to /{draft.blogPostSlug} first (CTA button opens Target URL). Switch Funnel Behavior to &quot;Direct Clean Redirect&quot; for direct redirect.
                      </p>
                    )}
                    {draft.funnelMode === "ad1_lander" && (
                      <p className="mt-1 text-[10px] text-emerald-300/90">
                        Funnel Ad 1: humans see a light 18+ lander at /lander/{draft.customSlug || "{slug}"}. Any click redirects to this Target URL (geo variants below apply). Bots/webdriver clicks are ignored.
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] text-rose-300">
                      Bot / Fake / VPN Fallback URL (This Link Only)
                    </label>
                    <input
                      type="text"
                      value={draft.botFallbackUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, botFallbackUrl: e.target.value }))}
                      placeholder="/blog or /privacy-policy"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-rose-500"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] text-amber-300">
                      Last 24h Repeat IP / Device URL
                    </label>
                    <input
                      type="text"
                      value={draft.repeat24hUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, repeat24hUrl: e.target.value }))}
                      placeholder="/blog or fallback URL"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="lg:col-span-1">
                    <label
                      className="block text-[11px] text-amber-300"
                      title="Allow up to N visits per IP/Device in 24h before routing to 24h Repeat URL"
                    >
                      24h Cap
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={draft.repeat24hLimit}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          repeat24hLimit: Math.max(1, Number(e.target.value || 1)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="lg:col-span-1">
                    <label className="block text-[11px] text-slate-400">Min Score</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.minTrustScore}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, minTrustScore: Number(e.target.value || 0) }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono text-xs text-white"
                    />
                  </div>
                </div>

                {/* Country-Specific Redirect Overrides (Optional — falls back to All Countries URL if blank) */}
                <div className="grid gap-3 rounded-lg border border-slate-800/80 bg-slate-900/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(
                    [
                      ["US Target URL (United States)", "targetUrlUs", "https://us-offer.com/..."],
                      ["UK Target URL (United Kingdom)", "targetUrlUk", "https://uk-offer.com/..."],
                      ["CA Target URL (Canada)", "targetUrlCa", "https://ca-offer.com/..."],
                      ["AU Target URL (Australia)", "targetUrlAu", "https://au-offer.com/..."],
                    ] as const
                  ).map(([labelText, fieldKey, placeholderText]) => (
                    <div key={fieldKey}>
                      <label className="block text-[10px] font-medium text-sky-300/90">
                        {labelText}
                      </label>
                      <input
                        type="text"
                        value={draft[fieldKey]}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, [fieldKey]: e.target.value }))
                        }
                        placeholder={`Optional (blank = All) ${placeholderText}`}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-sky-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <label className="flex cursor-pointer items-center gap-1.5 text-emerald-300 font-medium">
                      <input
                        type="checkbox"
                        checked={draft.redirectEnabled}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, redirectEnabled: e.target.checked }))
                        }
                      />
                      Redirect Enabled (uncheck = normal /{draft.blogPostSlug} blog page)
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={draft.requireRealHuman}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, requireRealHuman: e.target.checked }))
                        }
                      />
                      Only REAL_HUMAN
                    </label>
                    {draft.funnelMode === "blog_prelander" && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-sky-300">
                        <input
                          type="checkbox"
                          checked={syncPostCta}
                          onChange={(e) => setSyncPostCta(e.target.checked)}
                        />
                        Sync URL to /{draft.blogPostSlug} CTA Button
                      </label>
                    )}
                    <label className="flex cursor-pointer items-center gap-1.5 text-amber-200">
                      <input
                        type="checkbox"
                        checked={draft.repeat24hEnabled}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, repeat24hEnabled: e.target.checked }))
                        }
                      />
                      24h Repeat Rule
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-sky-200">
                      <input
                        type="checkbox"
                        checked={draft.stripIncomingParams}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, stripIncomingParams: e.target.checked }))
                        }
                      />
                      Strip Ad Tags (website_id, bid)
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={draft.customTagParams}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, customTagParams: e.target.value }))
                      }
                      placeholder="Own tag e.g. utm_source=apextech&ref={slug}"
                      className="w-60 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={savingLink}
                      className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {savingLink
                        ? "Saving..."
                        : draft.id
                          ? "Update Link Rules"
                          : "+ Create Short Link"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Short Links Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Short Link (Ads URL)</th>
                  <th className="px-4 py-2.5">Per-Link Funnel &amp; Bot Rules</th>
                  <th className="px-4 py-2.5 text-right">Hits / Human / Blocked</th>
                  <th className="px-4 py-2.5 text-center">Redirect Switch</th>
                  <th className="px-4 py-2.5 text-right">Stats &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading && links.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      Loading short links...
                    </td>
                  </tr>
                ) : links.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      No campaign short links yet. Create one above to run traffic with isolated rules.
                    </td>
                  </tr>
                ) : (
                  links.map((link) => {
                    const postScopeSlug = link.blog_post_slug || "top-ai";
                    const shortPath = `/r/${link.slug}`;
                    const scopedPath = `/${postScopeSlug}/r/${link.slug}`;
                    const shortUrl = `${base}${shortPath}`;
                    const popadsUrl = `${shortUrl}?utm_source=popads&website_id=[WEBSITEID]&bid=[BID]&quality=[QUALITY]&campaign=[CAMPAIGNID]`;
                    const isRedirectActive =
                      settings.globalEnabled && link.is_active === 1 && link.redirect_enabled === 1;

                    return (
                      <tr key={link.id} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3 align-top">
                          <div className="font-mono font-semibold text-sky-300">{shortPath}</div>
                          <div className="text-[11px] text-slate-300">
                            {link.label || "Untitled Campaign"}{" "}
                            <span className="font-mono text-[10px] text-slate-500">
                              (alias {scopedPath})
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void copyText(shortUrl, `short-${link.id}`)}
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800"
                            >
                              {copiedId === `short-${link.id}` ? "Copied ✓" : "Copy Link"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyText(popadsUrl, `pop-${link.id}`)}
                              className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-sky-500/20"
                            >
                              {copiedId === `pop-${link.id}` ? "Copied ✓" : "Copy PopAds"}
                            </button>
                            <a
                              href={shortPath}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                            >
                              Test ↗
                            </a>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                link.funnel_mode === "blog_prelander"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : link.funnel_mode === "ad1_lander"
                                    ? "bg-fuchsia-500/15 text-fuchsia-300"
                                    : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {link.funnel_mode === "blog_prelander"
                                ? `Single-Page → /#${link.blog_post_slug}`
                                : link.funnel_mode === "ad1_lander"
                                  ? `Funnel Ad 1 → /lander/${link.slug}`
                                  : `Direct Clean → ${link.target_url}`}
                            </span>
                            {link.funnel_mode === "blog_prelander" && link.target_url && (
                              <span className="max-w-[200px] truncate font-mono text-[10px] text-slate-500" title={link.target_url}>
                                (Offer: {link.target_url})
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            Bot → <span className="text-rose-300">{link.bot_fallback_url || "Stay"}</span>
                            {" • "}24h:{" "}
                            <span className="text-amber-300">
                              {link.repeat_24h_enabled === 1
                                ? `max ${link.repeat_24h_limit ?? 1}/24h → ${link.repeat_24h_url || "Stay"}`
                                : "Off"}
                            </span>
                            {" • "}Score ≥ {link.min_trust_score}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            Blog fallback: /{link.blog_post_slug} •{" "}
                            {link.strip_incoming_params === 1 ? "Ad tags stripped ✓" : "Forwarding tags"}
                            {link.custom_tag_params ? ` • +${link.custom_tag_params}` : ""}
                            {(link.target_url_us || link.target_url_uk || link.target_url_ca || link.target_url_au) && (
                              <span className="ml-1.5 text-sky-300">
                                • Geo:{" "}
                                {[
                                  link.target_url_us ? "US" : null,
                                  link.target_url_uk ? "UK" : null,
                                  link.target_url_ca ? "CA" : null,
                                  link.target_url_au ? "AU" : null,
                                ]
                                  .filter(Boolean)
                                  .join(", ")}
                                {" "}(else All)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right align-top font-mono">
                          <span className="text-slate-200">{link.total_hits}</span>
                          {" / "}
                          <span className="text-emerald-400">{link.human_redirects}</span>
                          {" / "}
                          <span className="text-rose-400">{link.blocked_hits}</span>
                        </td>

                        <td className="px-4 py-3 text-center align-top">
                          <button
                            type="button"
                            onClick={() =>
                              void toggleLinkField(
                                link,
                                "redirectEnabled",
                                link.redirect_enabled !== 1
                              )
                            }
                            title="Toggle Redirect vs Normal Blog Page on /r/<slug>"
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              isRedirectActive
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : link.redirect_enabled === 0
                                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                                  : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {link.redirect_enabled === 0
                              ? "DISABLED (BLOG)"
                              : !settings.globalEnabled
                                ? "MASTER OFF (BLOG)"
                                : "REDIRECT ON"}
                          </button>
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setStatsSlug(link.slug)}
                              className="rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25"
                            >
                              Stats &amp; Params
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDraft(draftFromLink(link));
                                setLinkFormOpen(true);
                              }}
                              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-white hover:bg-slate-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteLink(link)}
                              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                            >
                              Delete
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
        </div>
      )}

      {statsSlug && <LinkStatsModal slug={statsSlug} onClose={() => setStatsSlug(null)} />}
    </section>
  );
}
