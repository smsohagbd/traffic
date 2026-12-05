import type { Metadata } from "next";
import { env } from "@/lib/env";
import { PortalPage } from "@/components/PortalPage";
import { getRedirectSettings } from "@/lib/redirects-db";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const workerEnv = env as unknown as Env;
  const settings = await getRedirectSettings(workerEnv.DB);
  const portal = settings.portalConfig;

  return {
    title: portal.heading,
    description: portal.description.slice(0, 160),
    referrer: "strict-origin-when-cross-origin",
    robots: "noindex, nofollow",
  };
}

export default async function HomePage() {
  const workerEnv = env as unknown as Env;
  const settings = await getRedirectSettings(workerEnv.DB);

  return (
    <PortalPage portal={settings.portalConfig} customHeadCode={settings.customHeadCode} />
  );
}
