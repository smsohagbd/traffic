import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { getShortLinkMetadata, renderShortLinkRoute } from "@/components/ShortLinkRoute";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; shortSlug: string }>;
}): Promise<Metadata> {
  const { shortSlug } = await params;
  const workerEnv = env as unknown as Env;
  return getShortLinkMetadata(workerEnv.DB, shortSlug);
}

export default async function PostScopedShortRedirectPage({
  params,
}: {
  params: Promise<{ slug: string; shortSlug: string }>;
}) {
  const { slug, shortSlug } = await params;
  const workerEnv = env as unknown as Env;
  return renderShortLinkRoute(workerEnv.DB, shortSlug, slug);
}
