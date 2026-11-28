import { TelemetryCollector } from "./TelemetryCollector";

export function RedirectScreen({ slug }: { slug?: string }) {
  const noscriptSrc = slug
    ? `/api/collect/noscript?slug=${encodeURIComponent(slug)}`
    : "/api/collect/noscript";

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-white px-6 text-slate-800">
      <p className="text-sm font-medium tracking-wide text-slate-700">
        Redirecting, please wait...
      </p>
      <TelemetryCollector redirectSlug={slug} showFallbackPrompt />
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={noscriptSrc}
          alt=""
          width={1}
          height={1}
          style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
        />
      </noscript>
    </main>
  );
}
