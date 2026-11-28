import { notFound } from "next/navigation";
import { env } from "cloudflare:workers";
import { renderSinglePageSite } from "@/components/SinglePageServer";
import { isReservedPostSlug, sanitizePostSlug } from "@/lib/blog-db";

export const dynamic = "force-dynamic";

export default async function BlogPostSectionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clean = sanitizePostSlug(slug);
  if (!clean || isReservedPostSlug(clean)) {
    notFound();
  }

  const workerEnv = env as unknown as Env;
  return renderSinglePageSite(workerEnv.DB, { focusedSlug: clean });
}
