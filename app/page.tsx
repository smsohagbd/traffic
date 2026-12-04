import type { Metadata } from "next";
import { env } from "@/lib/env";
import { RedirectScreen } from "@/components/RedirectScreen";
import { PortalPage } from "@/components/PortalPage";
import { getRedirectSettings, hasCampaignTrackingParams } from "@/lib/redirects-db";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const workerEnv = env as unknown as Env;
  const settings = await getRedirectSettings(workerEnv.DB);
  const shouldRunGate =
    settings.globalEnabled &&
    settings.mainRedirectEnabled &&
    (settings.rootGateMode === "always" || hasCampaignTrackingParams(sp));

  const portal = settings.portalConfig;

  if (shouldRunGate) {
    return {
      title: "Redirecting...",
      description: "Please wait while we verify your connection.",
      referrer: "strict-origin-when-cross-origin",
    };
  }

  return {
    title: portal.heading,
    description: portal.description.slice(0, 160),
    referrer: "strict-origin-when-cross-origin",
    robots: "noindex, nofollow",
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const workerEnv = env as unknown as Env;
  const settings = await getRedirectSettings(workerEnv.DB);

  const shouldRunGate =
    settings.globalEnabled &&
    settings.mainRedirectEnabled &&
    (settings.rootGateMode === "always" || hasCampaignTrackingParams(sp));

  if (shouldRunGate) {
    return <RedirectScreen />;
  }

  return (
    <PortalPage portal={settings.portalConfig} customHeadCode={settings.customHeadCode} />
  );
}
