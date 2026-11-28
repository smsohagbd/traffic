"use client";

import type { BlogCtaButton } from "@/lib/types";

function parseTagPairs(raw: string): Array<[string, string]> {
  const cleaned = raw.trim().replace(/^\?+/, "");
  if (!cleaned) return [];
  const params = new URLSearchParams(cleaned);
  const out: Array<[string, string]> = [];
  params.forEach((v, k) => {
    if (k && /^[a-zA-Z0-9_.-]{1,64}$/.test(k)) out.push([k, v]);
  });
  return out;
}

function buildFinalHref(
  btn: BlogCtaButton,
  postSlug: string,
  customTagParams: string
): string {
  try {
    const u = new URL(btn.url);
    if (btn.appendSiteTag !== false && customTagParams) {
      for (const [k, v] of parseTagPairs(customTagParams)) {
        u.searchParams.set(k, v.replaceAll("{slug}", postSlug));
      }
    }
    return u.toString();
  } catch {
    return btn.url;
  }
}

export function CtaButtonGroup({
  buttons,
  postSlug,
  customTagParams,
}: {
  buttons: BlogCtaButton[];
  postSlug: string;
  customTagParams: string;
}) {
  if (buttons.length === 0) return null;

  const trackClick = () => {
    try {
      const body = JSON.stringify({ slug: postSlug });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/click", new Blob([body], { type: "application/json" }));
        return;
      }
      void fetch("/api/click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });
    } catch {
      // Ignore tracking failures so outbound user click is never blocked
    }
  };

  return (
    <div className="my-8 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Recommended Resources
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {buttons.map((btn, idx) => {
          const href = buildFinalHref(btn, postSlug, customTagParams);
          const referrerPolicy =
            btn.referrerMode === "none"
              ? "no-referrer"
              : btn.referrerMode === "post"
                ? "no-referrer-when-downgrade"
                : "strict-origin-when-cross-origin";
          const relAttr = btn.referrerMode === "none" ? "noopener noreferrer" : "noopener";

          const btnCls =
            btn.style === "emerald"
              ? "bg-emerald-600 text-white hover:bg-emerald-500"
              : btn.style === "dark"
                ? "bg-slate-900 text-white hover:bg-slate-800"
                : "bg-sky-600 text-white hover:bg-sky-500";

          return (
            <div
              key={`${btn.label}-${idx}`}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              {btn.subtext && (
                <p className="mb-3 text-xs text-slate-500">{btn.subtext}</p>
              )}
              <a
                href={href}
                target="_blank"
                rel={relAttr}
                referrerPolicy={referrerPolicy}
                onClick={trackClick}
                className={`inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition ${btnCls}`}
              >
                {btn.label}
              </a>
            </div>
          );
        })}
      </div>
    </div>
  );
}
