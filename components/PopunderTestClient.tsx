"use client";

import { useEffect, useState } from "react";

// Domain-agnostic: resolve against whatever host serves this page, so the simulator
// works on any domain without editing constants. A sample short-link slug is used.
const SAMPLE_SLUG = "sample-link";
const DEFAULT_TARGET_PATH = `/r/${SAMPLE_SLUG}`;

function currentOrigin(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

function defaultTargetUrl(): string {
  return `${currentOrigin()}${DEFAULT_TARGET_PATH}`;
}

export function PopunderTestClient() {
  const [targetUrl, setTargetUrl] = useState(defaultTargetUrl());
  const [appendPopAdsParams, setAppendPopAdsParams] = useState(true);
  const [triggerMode, setTriggerMode] = useState<"popunder_swap" | "popup_newtab">("popunder_swap");
  const [spawnedTarget, setSpawnedTarget] = useState<string | null>(null);
  const [blockedWarn, setBlockedWarn] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const [popupCount, setPopupCount] = useState(0);
  const [lastPopupMsg, setLastPopupMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("spawned") === "1") {
        setSpawnedTarget(sp.get("target") || defaultTargetUrl());
      }
    } catch {}
  }, []);

  const buildFinalUrl = (): string => {
    const raw = targetUrl.trim() || defaultTargetUrl();
    if (!appendPopAdsParams) return raw;
    try {
      const u = new URL(raw);
      if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "popads");
      if (!u.searchParams.has("website_id")) u.searchParams.set("website_id", "999999");
      if (!u.searchParams.has("bid")) u.searchParams.set("bid", "0.001");
      if (!u.searchParams.has("quality")) u.searchParams.set("quality", "high");
      return u.toString();
    } catch {
      return raw;
    }
  };

  const triggerPopupTest = (windowed: boolean) => {
    setBlockedWarn(false);
    setPopupCount((c) => c + 1);
    const finalUrl = buildFinalUrl();
    const win = windowed
      ? window.open(finalUrl, "ptg_popup_win", "width=460,height=740,scrollbars=yes,resizable=yes")
      : window.open(finalUrl, "_blank");
    if (!win) {
      setBlockedWarn(true);
      return;
    }
    setLastPopupMsg(
      `${windowed ? "Popup Window (460×740)" : "Popup New Tab"} opened → ${finalUrl}`
    );
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("[data-no-popunder]")) return;

    setBlockedWarn(false);
    setClickCount((c) => c + 1);
    const finalUrl = buildFinalUrl();

    if (triggerMode === "popup_newtab") {
      const win = window.open(finalUrl, "_blank");
      if (!win) setBlockedWarn(true);
      return;
    }

    // Real PopAds Tab-Swap Popunder:
    // 1) Open new foreground tab keeping this Test Page active
    // 2) Load the PopAds target URL in the background (original) tab
    const fgUrl = `${window.location.origin}${window.location.pathname}?spawned=1&target=${encodeURIComponent(finalUrl)}`;
    const fgWin = window.open(fgUrl, "_blank");
    if (!fgWin) {
      setBlockedWarn(true);
      return;
    }
    window.location.replace(finalUrl);
  };

  return (
    <div
      onClick={handlePageClick}
      className="min-h-screen cursor-pointer select-none bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 sm:p-8"
    >
      <div className="w-full max-w-2xl space-y-5">
        {spawnedTarget && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-center">
            <div className="text-sm font-bold text-emerald-300">
              ✅ New Tab Active (Test Page)
            </div>
            <p className="mt-1 text-xs text-emerald-100/90">
              Popunder triggered! Check your previous (background) tab — it is now loading:
            </p>
            <div className="mt-2 break-all rounded-lg bg-slate-950/70 px-3 py-1.5 font-mono text-[11px] text-emerald-200">
              {spawnedTarget}
            </div>
          </div>
        )}

        {blockedWarn && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/15 p-4 text-center text-xs text-rose-200">
            ⚠️ Browser popup blocker blocked <code>window.open</code>. Allow pop-ups for this site
            in your browser settings and tap anywhere again.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Section 1: Popunder Simulator */}
          <div className="rounded-3xl border-2 border-dashed border-sky-500/50 bg-sky-500/10 p-6 text-center shadow-lg transition hover:border-sky-400 hover:bg-sky-500/15 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-500/20 px-3 py-1 text-[10px] font-semibold text-sky-300">
                SECTION 1 • POPUNDER
              </div>
              <h1 className="mt-3 text-xl font-bold tracking-tight text-white">
                Background Popunder
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                পেজের যেকোনো ফাঁকা জায়গায় বা এই কার্ডে ক্লিক করলে নতুন ট্যাবে Test Page থাকবে,
                আর পেছনের (Popunder) ট্যাবে টার্গেট URL লোড হবে।
              </p>
            </div>
            <div className="mt-5 inline-flex justify-center rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950">
              Tap Anywhere for Popunder ({clickCount})
            </div>
          </div>

          {/* Section 2: Dedicated Popup Simulator */}
          <div
            data-no-popunder="true"
            className="cursor-default rounded-3xl border-2 border-emerald-500/45 bg-emerald-500/10 p-6 text-center shadow-lg flex flex-col justify-between"
          >
            <div>
              <div className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/20 px-3 py-1 text-[10px] font-semibold text-emerald-300">
                SECTION 2 • POPUP TEST
              </div>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-white">
                Foreground Popup
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                সরাসরি নতুন ট্যাব বা ছোট Popup উইন্ডোতে টার্গেট URL ওপেন করে দেখুন সামনে থেকে
                কীভাবে রিডাইরেক্ট হয়।
              </p>
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => triggerPopupTest(false)}
                className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                Open Popup in New Tab ({popupCount}) ↗
              </button>
              <button
                type="button"
                onClick={() => triggerPopupTest(true)}
                className="w-full rounded-xl border border-emerald-400/40 bg-slate-900/80 px-4 py-2 text-[11px] font-semibold text-emerald-300 transition hover:bg-slate-800"
              >
                Open Sized Popup Window (460×740)
              </button>
            </div>
          </div>
        </div>

        {lastPopupMsg && (
          <div
            data-no-popunder="true"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 font-mono text-[11px] text-emerald-200 break-all"
          >
            ✅ {lastPopupMsg}
          </div>
        )}

        {/* Settings Panel (Clicks inside here won't accidentally fire popunder) */}
        <div
          data-no-popunder="true"
          className="cursor-default space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">Popunder Target URL</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTargetUrl(`${currentOrigin()}${DEFAULT_TARGET_PATH}`)}
                className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-sky-300 hover:bg-slate-700"
              >
                Use this site
              </button>
              <button
                type="button"
                onClick={() => setTargetUrl(`${currentOrigin()}/`)}
                className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-emerald-300 hover:bg-slate-700"
              >
                Use homepage
              </button>
            </div>
          </div>

          <input
            type="url"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={appendPopAdsParams}
                onChange={(e) => setAppendPopAdsParams(e.target.checked)}
              />
              Append PopAds test tags (website_id, bid)
            </label>

            <select
              value={triggerMode}
              onChange={(e) =>
                setTriggerMode(
                  e.target.value === "popup_newtab" ? "popup_newtab" : "popunder_swap"
                )
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="popunder_swap">Popunder (New Tab = Test, Background = Target)</option>
              <option value="popup_newtab">Popup (New Tab = Target)</option>
            </select>
          </div>

          <div className="rounded-lg bg-slate-950/70 px-3 py-2 font-mono text-[10px] text-slate-400 break-all">
            Next URL: {buildFinalUrl()}
          </div>
        </div>
      </div>
    </div>
  );
}
