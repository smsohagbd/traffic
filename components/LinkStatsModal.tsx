"use client";

import { useEffect, useState } from "react";
import type { RedirectLinkDetailStats } from "@/lib/types";

export function LinkStatsModal({
  slug,
  onClose,
}: {
  slug: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<RedirectLinkDetailStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/redirects?slugStats=${encodeURIComponent(slug)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (active) setError("Could not load parameter statistics.");
          return;
        }
        const json = (await res.json()) as RedirectLinkDetailStats;
        if (active) setData(json);
      } catch {
        if (active) setError("Network error fetching link stats.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/70 px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-white">
              Short Link Inspector — <span className="font-mono text-sky-300">/r/{slug}</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              All incoming campaign parameters (website_id, bid, quality, utm_*), country stats &amp; routing outcomes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Close ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Loading stats &amp; parameters for /r/{slug}...
            </div>
          ) : error || !data ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
              {error || "No data found."}
            </div>
          ) : (
            <>
              {/* Summary Metrics */}
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-400">Total Hits</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {data.summary.totalHits}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {data.summary.uniqueIps} IPs • {data.summary.uniqueDevices} devices
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <div className="text-[11px] text-emerald-300">Real Humans</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                    {data.summary.realHuman}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Sent primary: {data.summary.humanRedirected}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
                  <div className="text-[11px] text-rose-300">Bots / DC / VPN</div>
                  <div className="mt-1 font-mono text-lg font-bold text-rose-400">
                    {data.summary.botsOrDc}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Fallback sent: {data.summary.botFallbackRedirected}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                  <div className="text-[11px] text-amber-300">24h Repeat Hits</div>
                  <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                    {data.summary.repeat24h}
                  </div>
                  <div className="text-[10px] text-slate-400">Same IP / device</div>
                </div>
                <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3">
                  <div className="text-[11px] text-sky-300">Blog Disabled Mode</div>
                  <div className="mt-1 font-mono text-lg font-bold text-sky-300">
                    {data.summary.blogPassiveHits}
                  </div>
                  <div className="text-[10px] text-slate-400">Normal blog view</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-400">Avg Trust Score</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {data.summary.avgTrustScore}/100
                  </div>
                </div>
              </div>

              {/* Visibility & Redirect Delivery Breakdown */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <div className="text-[11px] text-emerald-300">Visible Navigated</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                    {data.summary.visibleNavigated}
                  </div>
                </div>
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3">
                  <div className="text-[11px] text-indigo-300">Hidden (Popunder) Navigated</div>
                  <div className="mt-1 font-mono text-lg font-bold text-indigo-300">
                    {data.summary.hiddenNavigated}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-300">Sent (Unconfirmed)</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {data.summary.sentUnconfirmed}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                  <div className="text-[11px] text-amber-300">Closed Hidden / Stalled</div>
                  <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                    {data.summary.closedOrStalled}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                  <div className="text-[11px] text-cyan-300">Avg Confirm Time</div>
                  <div className="mt-1 font-mono text-lg font-bold text-cyan-300">
                    {data.summary.avgRedirectMs
                      ? `${(data.summary.avgRedirectMs / 1000).toFixed(2)}s`
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Received Parameters + PopAds Website Breakdown */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-sky-400">
                    Received URL Parameters (Stripped Before Outbound Redirect)
                  </h4>
                  {data.parameterBreakdown.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No query parameters received on /r/{slug} yet.
                    </p>
                  ) : (
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-slate-400">
                          <tr>
                            <th className="pb-2">Param Key</th>
                            <th className="pb-2">Value Received</th>
                            <th className="pb-2 text-right">Hits</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {data.parameterBreakdown.map((p, i) => (
                            <tr key={`${p.param_key}-${p.param_value}-${i}`}>
                              <td className="py-1.5 font-mono text-emerald-300">{p.param_key}</td>
                              <td className="max-w-[200px] truncate py-1.5 font-mono text-slate-200" title={p.param_value}>
                                {p.param_value}
                              </td>
                              <td className="py-1.5 text-right font-mono font-semibold text-white">
                                {p.hits}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-4">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      PopAds Website ID Quality on /r/{slug}
                    </h4>
                    {data.websiteBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No hits recorded yet.</p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-slate-400">
                          <tr>
                            <th className="pb-1.5">Website ID</th>
                            <th className="pb-1.5 text-right">Hits</th>
                            <th className="pb-1.5 text-right">Human</th>
                            <th className="pb-1.5 text-right">Bot/DC</th>
                            <th className="pb-1.5 text-right">Avg</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {data.websiteBreakdown.map((w) => (
                            <tr key={w.website_id}>
                              <td className="py-1 font-mono text-slate-200">{w.website_id}</td>
                              <td className="py-1 text-right font-mono">{w.total}</td>
                              <td className="py-1 text-right font-mono text-emerald-400">{w.real_human}</td>
                              <td className="py-1 text-right font-mono text-rose-400">{w.bots_or_dc}</td>
                              <td className="py-1 text-right font-mono text-white">{w.avg_score}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div className="border-t border-slate-800 pt-3">
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                      Referring Websites on /r/{slug}
                    </h4>
                    {data.referrerBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No referrer data yet.</p>
                    ) : (
                      <div className="max-h-40 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-800 text-slate-400">
                            <tr>
                              <th className="pb-1.5">Website / URL</th>
                              <th className="pb-1.5 text-right">Hits</th>
                              <th className="pb-1.5 text-right">Human</th>
                              <th className="pb-1.5 text-right">Bot/DC</th>
                              <th className="pb-1.5 text-right">Avg</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {data.referrerBreakdown.map((r) => (
                              <tr key={r.referrer}>
                                <td className="max-w-[190px] truncate py-1 font-mono text-cyan-200" title={r.referrer}>
                                  {r.referrer}
                                </td>
                                <td className="py-1 text-right font-mono">{r.total}</td>
                                <td className="py-1 text-right font-mono text-emerald-400">{r.real_human}</td>
                                <td className="py-1 text-right font-mono text-rose-400">{r.bots_or_dc}</td>
                                <td className="py-1 text-right font-mono text-white">{r.avg_score}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                    {data.routeDecisions.map((r) => (
                      <span
                        key={r.decision}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-slate-300"
                      >
                        {r.decision}: <strong className="text-white">{r.count}</strong>
                      </span>
                    ))}
                    {data.countries.map((c) => (
                      <span
                        key={c.country}
                        className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-200"
                      >
                        {c.country}: {c.total} ({c.avg_score} avg)
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Hits Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Recent Hits &amp; Raw Received Query Params ({data.recentHits.length})
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="pb-2">Time</th>
                        <th className="pb-2">IP &amp; Network</th>
                        <th className="pb-2">Verdict</th>
                        <th className="pb-2">Rule Outcome &amp; Dest</th>
                        <th className="pb-2">Received Params</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {data.recentHits.map((h) => (
                        <tr key={h.id}>
                          <td className="whitespace-nowrap py-2 text-slate-400">
                            {new Date(h.created_at).toLocaleString()}
                          </td>
                          <td className="py-2 font-mono text-slate-200">
                            {h.ip_address}{" "}
                            <span className="text-slate-400">
                              ({h.cf_country || "??"} • {h.ip_type})
                            </span>
                          </td>
                          <td className="py-2 font-mono">
                            <span
                              className={
                                h.verdict === "REAL_HUMAN" ? "text-emerald-400" : "text-rose-400"
                              }
                            >
                              {h.trust_score} {h.verdict}
                            </span>
                          </td>
                          <td className="max-w-[240px] truncate py-2 font-mono text-[11px]">
                            <span className="text-sky-300">{h.route_decision || "—"}</span>
                            {h.redirect_status && (
                              <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300">
                                {h.redirect_status}
                              </span>
                            )}
                            {h.redirected_to && (
                              <div className="truncate text-slate-400" title={h.redirected_to}>
                                → {h.redirected_to}
                              </div>
                            )}
                          </td>
                          <td className="max-w-[260px] truncate py-2 font-mono text-[10px] text-slate-400" title={h.query_params_json || ""}>
                            {h.query_params_json && h.query_params_json !== "{}"
                              ? h.query_params_json
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
