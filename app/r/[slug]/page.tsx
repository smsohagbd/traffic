import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { getShortLinkMetadata, renderShortLinkRoute } from "@/components/ShortLinkRoute";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const workerEnv = env as unknown as Env;
  return getShortLinkMetadata(workerEnv.DB, slug);
}

export default async function ShortRedirectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const workerEnv = env as unknown as Env;
  return renderShortLinkRoute(workerEnv.DB, slug);
}
