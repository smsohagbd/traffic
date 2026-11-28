"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { parseCustomHeadTags } from "@/lib/head-tags";

export function HeaderScriptsManager() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCode = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/redirects", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { settings?: { customHeadCode?: string } };
        setCode(data.settings?.customHeadCode ?? "");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCode();
  }, [loadCode]);

  const parsedSummary = useMemo(() => parseCustomHeadTags(code), [code]);
  const totalTags =
    parsedSummary.metas.length + parsedSummary.links.length + parsedSummary.scripts.length;

  const handleSave = async (nextCode: string) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/redirects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customHeadCode: nextCode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        settings?: { customHeadCode?: string };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Failed to save header code.");
        return;
      }
      setCode(data.settings?.customHeadCode ?? nextCode);
      setStatusMsg(nextCode.trim() ? "Header code saved & live on public site." : "Header code cleared.");
      window.setTimeout(() => setStatusMsg(null), 3000);
    } catch {
      setErrorMsg("Network error saving header code.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-white">
            Site Header Scripts &amp; Ad Verification (&lt;head&gt; — PopAds / Adsterra / Monetag)
          </h2>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              totalTags > 0
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            {loading
              ? "Loading..."
              : totalTags > 0
                ? `Active: ${parsedSummary.metas.length} meta • ${parsedSummary.scripts.length} script`
                : "No Header Tags"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
        >
          {expanded ? "Hide Header Box ▲" : "Edit Header / PopAds Code ▼"}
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
        <div className="space-y-3 border-t border-slate-800 pt-3">
          <p className="text-xs text-slate-400">
            Paste your PopAds popunder <code className="text-sky-300">&lt;script&gt;</code>, site
            verification <code className="text-sky-300">&lt;meta&gt;</code> tags, or Adsterra /
            Monetag header snippets below. These render on the public site (Home &amp; Blog
            sections) and are <strong className="text-slate-200">never</strong> injected on{" "}
            <code className="text-slate-300">/admin</code> or{" "}
            <code className="text-slate-300">/r/&lt;slug&gt;</code> redirect gates.
          </p>

          <textarea
            rows={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={`<!-- Example: PopAds Verification & Popunder Script -->\n<meta name="popads-verification-..." content="..." />\n<script type="text/javascript" data-cfasync="false">\n/* Paste PopAds / Adsterra / Monetag script here */\n</script>`}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-emerald-200 outline-none focus:border-sky-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-slate-400">
              Detected: {parsedSummary.metas.length} meta, {parsedSummary.links.length} link,{" "}
              {parsedSummary.scripts.length} script ({code.length}/32000 chars)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving || !code.trim()}
                onClick={() => void handleSave("")}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
              >
                Clear Code
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(code)}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Header Code"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
