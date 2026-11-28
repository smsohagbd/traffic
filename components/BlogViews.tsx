import Link from "next/link";
import type { BlogCategory, BlogPost } from "@/lib/types";
import { parseCtaButtons } from "@/lib/blog-db";
import { BlogShell } from "./BlogShell";
import { BlogMarkdown } from "./BlogMarkdown";
import { CtaButtonGroup } from "./CtaButtonGroup";
import { TelemetryCollector } from "./TelemetryCollector";

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "2026";
  }
}

export function BlogIndexView({
  categories,
  posts,
  activeCategory,
  passiveLogSlug,
}: {
  categories: BlogCategory[];
  posts: BlogPost[];
  activeCategory?: BlogCategory | null;
  passiveLogSlug?: string;
}) {
  const featured = posts[0] ?? null;
  const rest = featured ? posts.slice(1) : [];

  return (
    <BlogShell categories={categories} activeCategorySlug={activeCategory?.slug}>
      <TelemetryCollector passiveOnly redirectSlug={passiveLogSlug} />

      <div className="space-y-10">
        {/* Hero Header */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          {activeCategory ? (
            <>
              <span className="inline-block rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                Category
              </span>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                {activeCategory.name}
              </h1>
              <p className="mt-2 max-w-2xl text-base text-slate-600">
                {activeCategory.description || `Browse guides and tutorials in ${activeCategory.name}.`}
              </p>
            </>
          ) : (
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <span className="inline-block rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                  Independent Tech & SaaS Research
                </span>
                <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  Practical Guides on AI Workflows, Cloud Hosting & Modern Tools
                </h1>
                <p className="mt-3 text-base leading-relaxed text-slate-600">
                  Clear benchmarks, honest product comparisons, and lightweight checklists written
                  for builders, analysts, and digital operators.
                </p>
              </div>

              {featured && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:col-span-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-sky-700">{featured.cover_badge}</span>
                    <span>{featured.read_minutes} min read</span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-slate-900">
                    <Link href={`/${featured.slug}`} className="hover:text-sky-700">
                      {featured.title}
                    </Link>
                  </h2>
                  <p className="mt-2 line-clamp-3 text-sm text-slate-600">{featured.excerpt}</p>
                  <Link
                    href={`/${featured.slug}`}
                    className="mt-4 inline-flex items-center text-sm font-semibold text-sky-700 hover:text-sky-600"
                  >
                    Read Full Guide →
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Category Strip */}
        {categories.length > 0 && (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/category/${cat.slug}`}
                className={`rounded-2xl border p-4 transition ${
                  activeCategory?.slug === cat.slug
                    ? "border-sky-500 bg-sky-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{cat.name}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {cat.post_count ?? 0}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                  {cat.description || "Editorial guides & benchmarks"}
                </p>
              </Link>
            ))}
          </section>
        )}

        {/* Articles Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {activeCategory ? `Articles in ${activeCategory.name}` : "Latest Articles"}
            </h2>
            <span className="text-xs text-slate-500">{posts.length} published</span>
          </div>

          {posts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No published posts yet in this section.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {(activeCategory ? posts : [featured, ...rest].filter(Boolean) as BlogPost[]).map(
                (post) => (
                  <article
                    key={post.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <Link
                          href={`/category/${post.category_slug || "ai-tools"}`}
                          className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                        >
                          {post.category_name || "Guide"}
                        </Link>
                        <span className="text-slate-400">{post.read_minutes} min read</span>
                      </div>

                      <h3 className="mt-3 text-lg font-bold leading-snug text-slate-900">
                        <Link href={`/${post.slug}`} className="hover:text-sky-700">
                          {post.title}
                        </Link>
                      </h3>
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                        {post.excerpt}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <span>
                        {post.author_name} • {formatDate(post.created_at)}
                      </span>
                      <Link
                        href={`/${post.slug}`}
                        className="font-semibold text-sky-700 hover:text-sky-600"
                      >
                        Read →
                      </Link>
                    </div>
                  </article>
                )
              )}
            </div>
          )}
        </section>
      </div>
    </BlogShell>
  );
}

export function BlogArticleView({
  post,
  categories,
  relatedPosts,
  customTagParams,
  passiveLogSlug,
}: {
  post: BlogPost;
  categories: BlogCategory[];
  relatedPosts: BlogPost[];
  customTagParams: string;
  passiveLogSlug?: string;
}) {
  const buttons = parseCtaButtons(post.cta_buttons_json);

  return (
    <BlogShell categories={categories} activeCategorySlug={post.category_slug || undefined}>
      {/* Strictly passive telemetry on blog posts — zero auto-redirect for humans or crawlers */}
      <TelemetryCollector passiveOnly redirectSlug={passiveLogSlug} />

      <div className="grid gap-8 lg:grid-cols-12">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Link href="/blog" className="hover:text-slate-800">
              Blog
            </Link>
            <span>/</span>
            {post.category_slug && (
              <>
                <Link
                  href={`/category/${post.category_slug}`}
                  className="font-medium text-sky-700 hover:underline"
                >
                  {post.category_name || post.category_slug}
                </Link>
                <span>/</span>
              </>
            )}
            <span className="truncate font-mono text-slate-400">/{post.slug}</span>
          </div>

          {post.cover_badge && (
            <span className="mt-4 inline-block rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
              {post.cover_badge}
            </span>
          )}

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {post.title}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-4 border-b border-slate-100 pb-5 text-xs text-slate-500">
            <span>
              By <strong className="text-slate-700">{post.author_name}</strong>
            </span>
            <span>Updated {formatDate(post.updated_at)}</span>
            <span>{post.read_minutes} min read</span>
          </div>

          <p className="mt-5 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-base font-medium leading-relaxed text-slate-700">
            {post.excerpt}
          </p>

          <CtaButtonGroup
            buttons={buttons}
            postSlug={post.slug}
            customTagParams={customTagParams}
          />

          <div className="mt-4">
            <BlogMarkdown content={post.content} />
          </div>

          {buttons.length > 0 && (
            <div className="mt-8 border-t border-slate-100 pt-6">
              <CtaButtonGroup
                buttons={buttons}
                postSlug={post.slug}
                customTagParams={customTagParams}
              />
            </div>
          )}
        </article>

        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Browse Topics</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((c) => (
                <Link
                  key={c.id}
                  href={`/category/${c.slug}`}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                >
                  {c.name} ({c.post_count ?? 0})
                </Link>
              ))}
            </div>
          </div>

          {relatedPosts.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">More Guides</h2>
              <div className="mt-3 space-y-3">
                {relatedPosts.map((rp) => (
                  <Link
                    key={rp.id}
                    href={`/${rp.slug}`}
                    className="block rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-slate-300"
                  >
                    <div className="text-[11px] font-medium text-sky-700">
                      {rp.category_name || "Guide"} • {rp.read_minutes} min
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">{rp.title}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </BlogShell>
  );
}
