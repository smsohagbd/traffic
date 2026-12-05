import type { PortalConfig } from "@/lib/types";
import { parseCustomHeadTags } from "@/lib/head-tags";

/**
 * Home portal — a clean, static adult-friendly link directory.
 *
 * Deliberately makes NO client-side API calls (no telemetry/collect fetch). It is just a
 * heading, a short notice, and a list of "smart link" buttons (configured in the admin
 * panel), plus an optional body ad snippet (Adsterra popunder etc.). All traffic checking
 * and redirect logic stays on the /r/<slug> gate, not here. External links carry the site
 * as the referrer (strict-origin-when-cross-origin), so the destination sees only the main
 * site origin.
 */
export function PortalPage({
  portal,
  customHeadCode,
}: {
  portal: PortalConfig;
  customHeadCode?: string;
}) {
  const headTags = parseCustomHeadTags(customHeadCode);
  const bodyAd = parseCustomHeadTags(portal.adCode);
  const links = portal.links.filter((l) => l.url.trim());

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {headTags.metas.map((attrs, idx) => (
        <meta key={`custom-meta-${idx}`} {...attrs} />
      ))}
      {headTags.links.map((attrs, idx) => (
        <link key={`custom-link-${idx}`} {...attrs} />
      ))}
      {headTags.scripts.map((s, idx) =>
        s.inline ? (
          <script
            key={`custom-script-${idx}`}
            {...s.attrs}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: s.inline }}
          />
        ) : (
          <script key={`custom-script-${idx}`} {...s.attrs} />
        )
      )}

      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:py-16">
        <header className="space-y-3 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            {portal.heading}
          </h1>
          {portal.description && (
            <p className="mx-auto max-w-2xl whitespace-pre-line text-sm leading-relaxed text-slate-300">
              {portal.description}
            </p>
          )}
          {portal.showAgeNotice && (
            <p className="mx-auto w-fit rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-rose-300">
              18+ only
            </p>
          )}
        </header>

        {links.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-6 text-center text-sm text-slate-400">
            No links available yet. Please check back soon.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {links.map((link, idx) => (
              <li key={`${link.url}-${idx}`}>
                <a
                  href={link.url}
                  target="_blank"
                  // NOTE: keep "nofollow" but NOT "noreferrer" — noreferrer suppresses the
                  // Referer header entirely. With strict-origin-when-cross-origin the
                  // destination receives only this site's origin (https://domain.com/), no
                  // path/query, which is exactly the "main domain as referrer" requirement.
                  rel="noopener nofollow"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-sky-300 transition hover:border-sky-500 hover:bg-slate-800 hover:text-sky-200"
                >
                  <span className="truncate">{link.label || `Link ${idx + 1}`}</span>
                  <span aria-hidden className="shrink-0 text-slate-500">
                    &rarr;
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}

        <p className="text-center text-[11px] leading-relaxed text-slate-600">
          This page is a directory of external links. We are not responsible for external
          content. All links open in a new tab.
        </p>
      </main>

      {/* Optional body ad snippet (Adsterra popunder etc.) */}
      {bodyAd.scripts.map((s, idx) =>
        s.inline ? (
          <script
            key={`portal-ad-script-${idx}`}
            {...s.attrs}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: s.inline }}
          />
        ) : (
          <script key={`portal-ad-script-${idx}`} {...s.attrs} />
        )
      )}
    </div>
  );
}
