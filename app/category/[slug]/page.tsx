import { env } from "cloudflare:workers";
import { renderSinglePageSite } from "@/components/SinglePageServer";

export const dynamic = "force-dynamic";

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const workerEnv = env as unknown as Env;
  return renderSinglePageSite(workerEnv.DB, { focusedSlug: slug });
}
