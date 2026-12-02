import { getRequestExecutionContext } from "vinext/shims/request-context";
import { SinglePageBlog } from "@/components/SinglePageBlog";
import {
  getBlogPostBySlug,
  listBlogCategories,
  listBlogPosts,
  recordPostView,
  sanitizePostSlug,
} from "@/lib/blog-db";
import { getRedirectSettings } from "@/lib/redirects-db";

export async function renderSinglePageSite(
  db: D1Database,
  options: { focusedSlug?: string; passiveLogSlug?: string; customTagOverride?: string } = {}
) {
  const [categories, posts, settings] = await Promise.all([
    listBlogCategories(db),
    listBlogPosts(db, { publishedOnly: true, limit: 50 }),
    getRedirectSettings(db),
  ]);

  const cleanFocus = options.focusedSlug ? sanitizePostSlug(options.focusedSlug) : undefined;
  if (cleanFocus) {
    const matched =
      posts.find((p) => p.slug === cleanFocus) ?? (await getBlogPostBySlug(db, cleanFocus, true));
    if (matched) {
      const ctx = getRequestExecutionContext();
      if (ctx) ctx.waitUntil(recordPostView(db, matched.slug));
      else await recordPostView(db, matched.slug);
    }
  }

  return (
    <SinglePageBlog
      categories={categories}
      posts={posts}
      customTagParams={options.customTagOverride ?? settings.customTagParams}
      customHeadCode={settings.customHeadCode}
      focusedSlug={cleanFocus}
      passiveLogSlug={options.passiveLogSlug}
      contactEmail={process.env.CONTACT_EMAIL || "editorial@example.com"}
    />
  );
}
