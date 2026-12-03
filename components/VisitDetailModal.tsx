"use client";

import { useState } from "react";
import type { AnomalyFlag, VisitRecord } from "@/lib/types";

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatOffsetMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return "N/A";
  const sign = min >= 0 ? "+" : "-";
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

function InfoRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-800/70 py-2 text-xs last:border-b-0">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className={`text-right text-slate-100 break-all ${mono ? "font-mono" : ""}`}>
        {value === null || value === undefined || value === "" ? (
          <span className="text-slate-600">—</span>
        ) : (
          value
        )}
      </span>
    </div>
  );
}

function ScoreBar({ label, score }: { label: string; score: number }) {
  const color =
    score >= 75 ? "bg-emerald-500" : score >= 45 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono font-semibold text-white">{score}/100</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
      </div>
    </div>
  );
}

export function VisitDetailModal({
  visit,
  onClose,
}: {
  visit: VisitRecord;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "network" | "device" | "browser" | "raw">("overview");
  const [copiedRaw, setCopiedRaw] = useState(false);

  const flags = parseJsonSafe<AnomalyFlag[]>(visit.spoof_flags_json, []);
  const raw = parseJsonSafe<Record<string, any>>(visit.raw_fingerprint_json, {});
  const queryParams = parseJsonSafe<Record<string, string>>(visit.query_params_json, {});
  const webrtcIps = parseJsonSafe<string[]>(visit.webrtc_ips_json, []);
  const languages = parseJsonSafe<string[]>(visit.browser_languages, []);

  const breakdown = raw.assessment?.breakdown ?? {
    networkScore: 0,
    timezoneScore: 0,
    deviceScore: 0,
    fingerprintScore: 0,
    behaviorScore: 0,
  };
  const tzAnalysis = raw.tzAnalysis ?? {};
  const cfMeta = raw.cfMeta ?? {};
  const client = raw.client ?? null;

  const scoreColor =
    visit.trust_score >= 70
      ? "text-emerald-400 border-emerald-500/40 bg-emerald-500/10"
      : visit.trust_score >= 45
        ? "text-amber-300 border-amber-500/40 bg-amber-500/10"
        : "text-rose-400 border-rose-500/40 bg-rose-500/10";

  const copyRawJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(raw, null, 2));
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 1800);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/70 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className={`rounded-xl border px-3 py-1.5 font-mono text-lg font-bold ${scoreColor}`}>
              {visit.trust_score}/100
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{visit.verdict}</h3>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  {visit.ip_address}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] uppercase text-sky-300">
                  {visit.ip_type}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {new Date(visit.created_at).toLocaleString()} • Visit ID: <span className="font-mono">{visit.id}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Close ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-800 bg-slate-900/30 px-6 py-2">
          {(
            [
              ["overview", "Score & Flags"],
              ["network", "IP, Geo & Timezone"],
              ["device", "Hardware & Fingerprint"],
              ["browser", "Browser, Bot & Headers"],
              ["raw", "Raw JSON"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === id
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === "overview" && (
            <>
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Trust Score Breakdown (Bot Risk: {visit.bot_risk_score}%)
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ScoreBar label="Network & IP Quality (30%)" score={breakdown.networkScore ?? 0} />
                  <ScoreBar label="Device & Automation (28%)" score={breakdown.deviceScore ?? 0} />
                  <ScoreBar label="Timezone & Locale (20%)" score={breakdown.timezoneScore ?? 0} />
                  <ScoreBar label="Hardware Fingerprint (14%)" score={breakdown.fingerprintScore ?? 0} />
                  <ScoreBar label="Behavior & Execution (8%)" score={breakdown.behaviorScore ?? 0} />
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Detected Signals & Anomaly Flags ({flags.length})
                </h4>
                {flags.length === 0 ? (
                  <p className="text-xs text-emerald-400">
                    No anomalies or spoofing indicators detected. Device and IP signals are consistent.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {flags.map((flag, i) => {
                      const badge =
                        flag.severity === "high"
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                          : flag.severity === "medium"
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                            : flag.severity === "low"
                              ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                              : "border-slate-700 bg-slate-800 text-slate-300";
                      return (
                        <div
                          key={`${flag.code}-${i}`}
                          className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${badge}`}>
                                {flag.severity}
                              </span>
                              <span className="text-xs font-semibold text-white">{flag.title}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              {flag.category} • -{flag.penalty} pts
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-400">{flag.detail}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    PopAds & Campaign Params
                  </h4>
                  <InfoRow label="Website ID" value={visit.popads_website_id} mono />
                  <InfoRow label="Bid / Cost" value={visit.popads_bid} mono />
                  <InfoRow label="Quality" value={visit.popads_quality} mono />
                  <InfoRow label="Category" value={visit.popads_category} />
                  <InfoRow label="UTM Source" value={visit.utm_source} />
                  <InfoRow label="UTM Campaign" value={visit.utm_campaign} />
                  <InfoRow label="Referrer" value={visit.referrer} />
                  <InfoRow label="Landing Path" value={visit.path || "/"} mono />
                  <InfoRow label="Redirect Link" value={visit.redirect_slug ? `/r/${visit.redirect_slug}` : "Main (/)"} mono />
                  <InfoRow label="Route Decision" value={visit.route_decision || "—"} mono />
                  <InfoRow label="Redirected To" value={visit.redirected_to ?? "Blocked / Stayed"} mono />
                  <InfoRow label="All Query Params" value={Object.keys(queryParams).length > 0 ? JSON.stringify(queryParams) : null} mono />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Engagement & Timing
                  </h4>
                  <InfoRow label="JS Executed" value={visit.js_executed ? "Yes" : "No (Noscript)"} />
                  <InfoRow label="Client Collect Time" value={raw.timing?.clientCollectMs !== null && raw.timing?.clientCollectMs !== undefined ? `${raw.timing.clientCollectMs} ms` : null} mono />
                  <InfoRow label="Server Edge Time" value={raw.timing?.serverProcessingMs !== null && raw.timing?.serverProcessingMs !== undefined ? `${raw.timing.serverProcessingMs} ms` : null} mono />
                  <InfoRow
                    label="Redirect Triggered"
                    value={
                      visit.redirect_started_ms !== null && visit.redirect_started_ms !== undefined
                        ? `${visit.redirect_started_ms} ms`
                        : null
                    }
                    mono
                  />
                  <InfoRow
                    label="Redirect Confirmed"
                    value={
                      visit.redirect_confirmed_at && visit.redirect_confirmed_at > visit.created_at
                        ? `${visit.redirect_confirmed_at - visit.created_at} ms`
                        : null
                    }
                    mono
                  />
                  <InfoRow label="Redirect Status" value={visit.redirect_status ?? null} mono />
                  <InfoRow label="Dwell Time" value={`${visit.dwell_ms} ms`} mono />
                  <InfoRow label="Mouse Moves" value={visit.mouse_moves} mono />
                  <InfoRow label="Clicks" value={visit.clicks} mono />
                  <InfoRow label="Scroll Depth" value={`${visit.scroll_depth}%`} mono />
                  <InfoRow label="Touch Events" value={visit.touch_events} mono />
                  <InfoRow label="Tab Focused" value={visit.was_focused ? "Yes" : "No"} />
                  <InfoRow label="Visibility" value={visit.visibility_state} />
                </div>
              </div>
            </>
          )}

          {tab === "network" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  IP Intelligence & Network Classification
                </h4>
                <InfoRow label="IP Address" value={`${visit.ip_address} (${visit.ip_version ?? "?"})`} mono />
                <InfoRow label="IP Classification" value={visit.ip_type.toUpperCase()} />
                <InfoRow label="Provider / Brand" value={visit.ip_provider_name} />
                <InfoRow label="ASN" value={visit.cf_asn ? `AS${visit.cf_asn}` : null} mono />
                <InfoRow label="AS Organization" value={visit.cf_as_org} />
                <InfoRow label="Is Datacenter" value={visit.is_datacenter ? "YES" : "No"} />
                <InfoRow label="Is Residential" value={visit.is_residential ? "YES" : "No"} />
                <InfoRow label="Is Mobile Carrier" value={visit.is_mobile_carrier ? "YES" : "No"} />
                <InfoRow label="Is VPN" value={visit.is_vpn ? "YES" : "No"} />
                <InfoRow label="Is Proxy" value={visit.is_proxy ? "YES" : "No"} />
                <InfoRow label="Is Tor" value={visit.is_tor ? "YES" : "No"} />
                <InfoRow label="Is Crawler" value={visit.is_crawler ? "YES" : "No"} />
                <InfoRow label="Intel Source" value={visit.ip_intel_source} mono />
                <InfoRow label="WebRTC Public IPs" value={webrtcIps.length ? webrtcIps.join(", ") : "None leaked"} mono />
                <InfoRow label="WebRTC Mismatch" value={visit.webrtc_ip_mismatch ? "YES (Leak!)" : "No"} />
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Timezone & Geo Consistency
                  </h4>
                  <InfoRow label="Match Status" value={visit.tz_match_status} />
                  <InfoRow label="IP Timezone" value={`${visit.cf_timezone ?? "N/A"} (${formatOffsetMinutes(visit.ip_tz_offset)})`} mono />
                  <InfoRow label="Browser Timezone" value={`${visit.browser_timezone ?? "N/A"} (${formatOffsetMinutes(tzAnalysis.browserCalculatedOffsetMinutes)})`} mono />
                  <InfoRow label="Date.getTimezoneOffset()" value={visit.browser_tz_offset !== null ? `${visit.browser_tz_offset} min` : null} mono />
                  <InfoRow label="IANA vs Date API Valid" value={tzAnalysis.ianaOffsetValid === null ? "N/A" : tzAnalysis.ianaOffsetValid ? "Valid" : "SPOOFED"} />
                  <InfoRow label="Timezone Delta" value={visit.tz_diff_minutes !== null ? `${visit.tz_diff_minutes} min` : null} mono />
                  <InfoRow label="Browser Languages" value={languages.join(", ")} mono />
                  <InfoRow label="Accept-Language" value={visit.accept_language} mono />
                  <InfoRow label="Lang / Country Match" value={visit.language_country_match === null ? "N/A" : visit.language_country_match ? "Match" : "Mismatch"} />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Cloudflare Edge Telemetry
                  </h4>
                  <InfoRow label="Country / Region / City" value={[visit.cf_country, visit.cf_region, visit.cf_city].filter(Boolean).join(" / ")} />
                  <InfoRow label="Postal / Continent" value={[visit.cf_postal_code, visit.cf_continent].filter(Boolean).join(" • ")} />
                  <InfoRow label="Coordinates" value={visit.cf_latitude !== null ? `${visit.cf_latitude}, ${visit.cf_longitude}` : null} mono />
                  <InfoRow label="CF Edge Colo" value={visit.cf_colo} mono />
                  <InfoRow label="Protocol / TLS" value={[visit.cf_http_protocol, visit.cf_tls_version, visit.cf_tls_cipher].filter(Boolean).join(" • ")} mono />
                  <InfoRow label="TCP RTT to Edge" value={visit.cf_client_tcp_rtt !== null ? `${visit.cf_client_tcp_rtt} ms` : null} mono />
                  <InfoRow label="CF Bot Score" value={visit.cf_bot_score !== null ? `${visit.cf_bot_score}/99` : "Enterprise only"} mono />
                </div>
              </div>
            </div>
          )}

          {tab === "device" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Graphics, Audio & Font Hashes
                </h4>
                <InfoRow label="Composite Fingerprint ID" value={visit.fingerprint_hash} mono />
                <InfoRow label="Repeat Fingerprint Hits" value={visit.repeat_fingerprint_count ?? 1} mono />
                <InfoRow label="Canvas 2D Hash" value={visit.canvas_hash} mono />
                <InfoRow label="Canvas Double-Render Noise" value={visit.canvas_noise_detected ? "DETECTED (Randomizer)" : "Clean"} />
                <InfoRow label="WebGL Hash" value={visit.webgl_hash} mono />
                <InfoRow label="WebGL Vendor" value={visit.webgl_vendor} />
                <InfoRow label="WebGL Renderer (GPU)" value={visit.webgl_renderer} />
                <InfoRow label="WebGL Extensions" value={client?.graphics?.webglExtensionsCount} mono />
                <InfoRow label="AudioContext Hash" value={visit.audio_hash} mono />
                <InfoRow label="Fonts Hash & Count" value={`${visit.fonts_hash ?? "—"} (${visit.fonts_count} fonts)`} mono />
                <InfoRow label="Detected Fonts" value={client?.fonts?.detected?.join(", ")} />
                <InfoRow label="JS Math Hash" value={client?.capabilities?.mathHash} mono />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Display, Hardware & Sensors
                </h4>
                <InfoRow label="Screen Resolution" value={visit.screen_resolution} mono />
                <InfoRow label="Viewport Size" value={visit.viewport_size} mono />
                <InfoRow label="Outer Window Size" value={client ? `${client.screen.outerWidth}x${client.screen.outerHeight}` : null} mono />
                <InfoRow label="Device Pixel Ratio" value={visit.device_pixel_ratio} mono />
                <InfoRow label="Color Depth / HDR" value={client ? `${client.screen.colorDepth}-bit / HDR:${client.screen.hdrSupported}` : null} mono />
                <InfoRow label="Pointer / Hover" value={client ? `coarse:${client.screen.pointerCoarse} hoverNone:${client.screen.hoverNone}` : null} mono />
                <InfoRow label="CPU Cores (hardwareConcurrency)" value={visit.hardware_concurrency} mono />
                <InfoRow label="RAM (deviceMemory)" value={visit.device_memory !== null ? `${visit.device_memory} GB` : null} mono />
                <InfoRow label="Max Touch Points" value={visit.max_touch_points} mono />
                <InfoRow
                  label="Media Devices"
                  value={
                    client?.capabilities?.mediaDevices
                      ? `mic:${client.capabilities.mediaDevices.audioinput} cam:${client.capabilities.mediaDevices.videoinput} spk:${client.capabilities.mediaDevices.audiooutput}`
                      : null
                  }
                  mono
                />
                <InfoRow
                  label="Battery"
                  value={
                    client?.capabilities?.batteryLevel !== null && client?.capabilities?.batteryLevel !== undefined
                      ? `${Math.round(client.capabilities.batteryLevel * 100)}% (charging:${client.capabilities.batteryCharging})`
                      : null
                  }
                  mono
                />
                <InfoRow
                  label="Connection API"
                  value={
                    client?.capabilities?.effectiveType
                      ? `${client.capabilities.effectiveType} (${client.capabilities.downlink} Mbps, RTT ${client.capabilities.rtt}ms)`
                      : null
                  }
                  mono
                />
              </div>
            </div>
          )}

          {tab === "browser" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Browser & Automation Checks
                </h4>
                <InfoRow label="Browser" value={`${visit.browser_name ?? "?"} ${visit.browser_version ?? ""}`} />
                <InfoRow label="OS" value={`${visit.os_name ?? "?"} ${visit.os_version ?? ""}`} />
                <InfoRow label="Device Type" value={visit.device_type} />
                <InfoRow label="navigator.platform" value={client?.navigator?.platform} mono />
                <InfoRow label="navigator.webdriver" value={visit.is_webdriver ? "TRUE (Bot!)" : "false"} />
                <InfoRow label="Headless Indicators" value={client?.automation?.headlessIndicators?.join(", ") || "None"} mono />
                <InfoRow label="Tampered Prototypes" value={client?.automation?.tamperedFunctions?.join(", ") || "None"} mono />
                <InfoRow label="Is In-App WebView" value={visit.is_webview ? `YES (${client?.automation?.webViewHints?.join(", ") || cfMeta?.headers?.xRequestedWith || "WV"})` : "No"} />
                <InfoRow label="Notification / Perm" value={client ? `${client.automation.notificationPermission} / ${client.automation.permissionsQueryState}` : null} mono />
                <InfoRow label="Speech Voices" value={client?.automation?.speechVoicesCount} mono />
                <InfoRow label="Plugins / MimeTypes" value={client ? `${client.navigator.pluginsCount} / ${client.navigator.mimeTypesCount}` : null} mono />
                <InfoRow label="eval.toString().length" value={client?.automation?.evalLength} mono />
                <InfoRow label="User-Agent" value={visit.user_agent} mono />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  HTTP Headers & Client Hints
                </h4>
                <InfoRow label="Sec-CH-UA" value={cfMeta?.headers?.secChUa} mono />
                <InfoRow label="Sec-CH-UA-Platform" value={cfMeta?.headers?.secChUaPlatform} mono />
                <InfoRow label="Sec-CH-UA-Mobile" value={cfMeta?.headers?.secChUaMobile} mono />
                <InfoRow label="Sec-CH-UA-Model" value={cfMeta?.headers?.secChUaModel} mono />
                <InfoRow label="X-Requested-With" value={cfMeta?.headers?.xRequestedWith} mono />
                <InfoRow label="Sec-Fetch-Site / Mode" value={[cfMeta?.headers?.secFetchSite, cfMeta?.headers?.secFetchMode].filter(Boolean).join(" / ")} mono />
                <InfoRow label="Accept-Encoding" value={cfMeta?.headers?.acceptEncoding} mono />
                <InfoRow label="High-Entropy UAD Platform" value={client?.navigator?.userAgentData?.platform} mono />
                <InfoRow label="High-Entropy UAD Model" value={client?.navigator?.userAgentData?.model} mono />
                <InfoRow label="High-Entropy UAD Arch" value={client?.navigator?.userAgentData ? `${client.navigator.userAgentData.architecture ?? ""} ${client.navigator.userAgentData.bitness ?? ""}` : null} mono />
                <InfoRow label="Landing URL" value={visit.landing_url} mono />
              </div>
            </div>
          )}

          {tab === "raw" && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Complete Raw Fingerprint Payload
                </h4>
                <button
                  onClick={copyRawJson}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  {copiedRaw ? "Copied ✓" : "Copy JSON"}
                </button>
              </div>
              <pre className="max-h-[55vh] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-sky-200">
                {JSON.stringify(raw, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
