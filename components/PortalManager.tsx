"use client";

import { useCallback, useEffect, useState } from "react";
import type { PortalConfig, PortalLink } from "@/lib/types";

const EMPTY_PORTAL: PortalConfig = {
  heading: "",
  description: "",
  destinationUrl: "",
  links: [],
  adCode: "",
  showAgeNotice: true,
};

export function PortalManager() {
  const [portal, setPortal] = useState<PortalConfig>(EMPTY_PORTAL);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/redirects", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { settings?: { portalConfig?: PortalConfig } };
        if (data.settings?.portalConfig) setPortal(data.settings.portalConfig);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setLink = (idx: number, patch: Partial<PortalLink>) => {
    setPortal((p) => ({
      ...p,
      links: p.links.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));
  };

  const addLink = () => {
    setPortal((p) => ({ ...p, links: [...p.links, { label: `Link ${p.links.length + 1}`, url: "" }] }));
  };

  const removeLink = (idx: number) => {
    setPortal((p) => ({ ...p, links: p.links.filter((_, i) => i !== idx) }));
  };

  const moveLink = (idx: number, dir: -1 | 1) => {
    setPortal((p) => {
      const next = [...p.links];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return p;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...p, links: next };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/redirects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portalConfig: portal }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        settings?: { portalConfig?: PortalConfig };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Failed to save portal.");
        return;
      }
      if (data.settings?.portalConfig) setPortal(data.settings.portalConfig);
      setStatusMsg("Home portal saved & live.");
      window.setTimeout(() => setStatusMsg(null), 3000);
    } catch {
      setErrorMsg("Network error saving portal.");
    } finally {
      setSaving(false);
    }
  };

  const validLinks = portal.links.filter((l) => l.url.trim()).length;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-white">Home Portal (Link Directory &amp; Ad Code)</h2>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
            {loading ? "Loading..." : `${validLinks} active link${validLinks === 1 ? "" : "s"}`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
        >
          {expanded ? "Hide Portal Editor \u2212" : "Edit Home Portal \u2192"}
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {expanded && (
        <div className="space-y-4 border-t border-slate-800 pt-3">
          <p className="text-xs text-slate-400">
            This is the public home page (shown when the redirect gate is off). It is a clean
            adult-friendly link directory — no explicit media. Add smart-link buttons below and
            paste your Adsterra popunder code. Links open with the site as referrer.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-300">Heading</span>
              <input
                type="text"
                value={portal.heading}
                onChange={(e) => setPortal((p) => ({ ...p, heading: e.target.value }))}
                placeholder="18+ Adult Inventory"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
              />
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={portal.showAgeNotice}
                onChange={(e) => setPortal((p) => ({ ...p, showAgeNotice: e.target.checked }))}
              />
              Show &quot;18+ only&quot; notice
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-300">
              Homepage destination link (all Watch, image and Share actions)
            </span>
            <input
              type="url"
              value={portal.destinationUrl}
              onChange={(e) => setPortal((p) => ({ ...p, destinationUrl: e.target.value }))}
              placeholder="https://your-offer.example/..."
              className="w-full rounded-lg border border-sky-500/50 bg-slate-950 px-3 py-2 font-mono text-sm text-sky-200 outline-none focus:border-sky-400"
            />
            <span className="mt-1 block text-[10px] text-slate-500">
              Ekhaney sudhu 1ta link din. Homepage-er sob clickable item ei link-e jabe.
            </span>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-300">
              Description / notice text
            </span>
            <textarea
              rows={3}
              value={portal.description}
              onChange={(e) => setPortal((p) => ({ ...p, description: e.target.value }))}
              placeholder="This is an adult inventory directory. Browse the links below..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">
                Smart Links ({portal.links.length})
              </span>
              <button
                type="button"
                onClick={addLink}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                + Add Link
              </button>
            </div>
            {portal.links.length === 0 && (
              <p className="text-[11px] text-slate-500">No links yet. Click &quot;Add Link&quot;.</p>
            )}
            <div className="space-y-2">
              {portal.links.map((link, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2 sm:grid-cols-[1fr_2fr_auto]"
                >
                  <input
                    type="text"
                    value={link.label}
                    onChange={(e) => setLink(idx, { label: e.target.value })}
                    placeholder={`Link ${idx + 1}`}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                  />
                  <input
                    type="url"
                    value={link.url}
                    onChange={(e) => setLink(idx, { url: e.target.value })}
                    placeholder="https://smart-link.example/abc"
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-sky-200 outline-none focus:border-sky-500"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveLink(idx, -1)}
                      disabled={idx === 0}
                      className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                      title="Move up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLink(idx, 1)}
                      disabled={idx === portal.links.length - 1}
                      className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                      title="Move down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLink(idx)}
                      className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      title="Remove"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-300">
              Body Ad Code (Adsterra popunder / etc.)
            </span>
            <textarea
              rows={5}
              value={portal.adCode}
              onChange={(e) => setPortal((p) => ({ ...p, adCode: e.target.value }))}
              placeholder={`<!-- Paste Adsterra popunder script here -->\n<script type="text/javascript">\n/* ... */\n</script>`}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-emerald-200 outline-none focus:border-sky-500"
            />
            <span className="mt-1 block text-[10px] text-slate-500">
              Rendered only on the home portal (not on /admin or /r/&lt;slug&gt;).
            </span>
          </label>

          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Portal"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
