import { env } from "cloudflare:workers";
import { renderSinglePageSite } from "@/components/SinglePageServer";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const workerEnv = env as unknown as Env;
  return renderSinglePageSite(workerEnv.DB);
}
