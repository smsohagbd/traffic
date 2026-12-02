import type { BlogCategory, BlogPost } from "@/lib/types";
import { BlogMarkdown } from "./BlogMarkdown";
import { CtaButtonGroup } from "./CtaButtonGroup";
import { ExpandablePostContent } from "./SinglePageSectionsClient";
import { TelemetryCollector } from "./TelemetryCollector";
import { parseCtaButtons } from "@/lib/blog-db";
import { parseCustomHeadTags } from "@/lib/head-tags";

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

export function SinglePageBlog({
  categories,
  posts,
  customTagParams,
  customHeadCode = "",
  focusedSlug,
  passiveLogSlug,
  contactEmail = "editorial@example.com",
}: {
  categories: BlogCategory[];
  posts: BlogPost[];
  customTagParams: string;
  customHeadCode?: string;
  focusedSlug?: string;
  passiveLogSlug?: string;
  contactEmail?: string;
}) {
  const headTags = parseCustomHeadTags(customHeadCode);
  const featured =
    (focusedSlug ? posts.find((p) => p.slug === focusedSlug) : null) ??
    posts.find((p) => p.is_featured === 1) ??
    posts[0] ??
    null;

  const featuredButtons = featured ? parseCtaButtons(featured.cta_buttons_json) : [];

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col scroll-smooth">
      {headTags.metas.map((attrs, idx) => (
        <meta key={`custom-meta-${idx}`} {...attrs} />
      ))}
      {headTags.links.map((attrs, idx) => (
        <link key={`custom-link-${idx}`} {...attrs} />
      ))}
      {headTags.scripts.map((s, idx) =>
        s.inline ? (
          <script
            key={`custom-script-${idx}`}
            {...s.attrs}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: s.inline }}
          />
        ) : (
          <script key={`custom-script-${idx}`} {...s.attrs} />
        )
      )}
      <TelemetryCollector passiveOnly redirectSlug={passiveLogSlug} />

      {/* Single-Page Anchor Sticky Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-tight text-white">
              AT
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">
              ApexTech Brief
            </span>
          </a>

          <nav className="flex flex-wrap items-center gap-1.5 text-sm">
            {featured && (
              <a
                href={`#${featured.slug}`}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white transition hover:bg-slate-800"
              >
                Featured
              </a>
            )}
            {categories.map((cat) => (
              <a
                key={cat.id}
                href={`#${cat.slug}`}
                className="rounded-lg px-3 py-1.5 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                {cat.name}
              </a>
            ))}
            <a
              href="#about"
              className="rounded-lg px-3 py-1.5 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              About
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-8 sm:px-6">
        {/* Hero & Featured Guide Section */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <span className="inline-block rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                Single-Page Editorial Publication
              </span>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Practical Guides on AI Workflows, Cloud Hosting &amp; SaaS Tools
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600">
                Browse every topic below on one fast page—benchmarks, minimalist toolkits, cloud
                reliability checklists, and recommended resources.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <a
                    key={cat.id}
                    href={`#${cat.slug}`}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                  >
                    #{cat.name} ({posts.filter((p) => p.category_id === cat.id).length})
                  </a>
                ))}
              </div>
            </div>

            {featured && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 lg:col-span-6">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-sky-700">
                    {featured.cover_badge || "Featured Guide"}
                  </span>
                  <span>
                    {featured.category_name || "Guide"} • {featured.read_minutes} min read
                  </span>
                </div>
                <h2 className="mt-2 text-xl font-bold text-slate-900">{featured.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{featured.excerpt}</p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <a
                    href={`#${featured.slug}`}
                    className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Jump to Guide ↓
                  </a>
                  <span className="text-xs text-slate-500">
                    By {featured.author_name} • {formatDate(featured.updated_at)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Featured Full Article Spotlight */}
        {featured && (
          <article
            id={featured.slug}
            className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="rounded-full bg-sky-50 px-3 py-1 font-semibold text-sky-700">
                {featured.category_name || "Featured"}
              </span>
              <span>•</span>
              <span>{featured.read_minutes} min read</span>
              <span>•</span>
              <span>
                By <strong className="text-slate-700">{featured.author_name}</strong>
              </span>
              <span>•</span>
              <span>Updated {formatDate(featured.updated_at)}</span>
            </div>

            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {featured.title}
            </h2>
            <p className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-base font-medium leading-relaxed text-slate-700">
              {featured.excerpt}
            </p>

            <CtaButtonGroup
              buttons={featuredButtons}
              postSlug={featured.slug}
              customTagParams={customTagParams}
            />

            <BlogMarkdown content={featured.content} />
          </article>
        )}

        {/* Category-Wise Sections */}
        {categories.map((cat) => {
          const catPosts = posts.filter(
            (p) => p.category_id === cat.id && p.id !== featured?.id
          );
          if (catPosts.length === 0 && featured?.category_id !== cat.id) return null;

          return (
            <section
              key={cat.id}
              id={cat.slug}
              className="scroll-mt-24 space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
            >
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-sky-700">
                    Section
                  </span>
                  <h2 className="mt-1 text-2xl font-extrabold text-slate-900">{cat.name}</h2>
                  {cat.description && (
                    <p className="mt-1 text-sm text-slate-600">{cat.description}</p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {posts.filter((p) => p.category_id === cat.id).length} guide(s)
                </span>
              </div>

              {catPosts.length === 0 ? (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
                  Featured article above covers this topic:{" "}
                  <a href={`#${featured?.slug}`} className="font-semibold text-sky-700 hover:underline">
                    {featured?.title} ↑
                  </a>
                </div>
              ) : (
                <div className="space-y-6">
                  {catPosts.map((post) => (
                    <article
                      key={post.id}
                      id={post.slug}
                      className="scroll-mt-24 rounded-2xl border border-slate-200 bg-slate-50/40 p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-slate-700 border border-slate-200">
                          {post.cover_badge || cat.name}
                        </span>
                        <span>
                          {post.author_name} • {post.read_minutes} min read • {formatDate(post.updated_at)}
                        </span>
                      </div>

                      <h3 className="mt-3 text-xl font-bold text-slate-900">{post.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">{post.excerpt}</p>

                      <ExpandablePostContent
                        post={post}
                        defaultExpanded={focusedSlug === post.slug}
                        customTagParams={customTagParams}
                        renderedBody={<BlogMarkdown content={post.content} />}
                      />
                    </article>
                  ))}
                </div>
              )}
            </section>
          );
        })}

        {/* Editorial Info, Privacy Policy & Contact Sections (All on Single Page) */}
        <section
          id="about"
          className="scroll-mt-24 grid gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:grid-cols-3"
        >
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">About ApexTech Brief</h2>
            <p className="text-sm leading-relaxed text-slate-600">
              ApexTech Brief is an independent digital publication covering AI software workflows,
              cloud infrastructure, and minimalist SaaS toolkits. Guides emphasize practical latency,
              clear pricing, and transparent partner recommendations.
            </p>
          </div>

          <div id="privacy-policy" className="scroll-mt-24 space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Privacy Policy</h2>
            <p className="text-sm leading-relaxed text-slate-600">
              We process standard edge connection signals and aggregated browser telemetry strictly
              to prevent automated scraping and abusive traffic. Outbound resource buttons link to
              external partner sites subject to their own privacy terms.
            </p>
          </div>

          <div id="contact" className="scroll-mt-24 space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Contact Editorial</h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Questions, technical corrections, or partnership inquiries can be sent to{" "}
              <span className="font-mono text-slate-800">{contactEmail}</span>{" "}
              (typical response within 1–2 business days).
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div>
            <span className="font-semibold text-slate-700">ApexTech Brief</span> — Single-page AI,
            Cloud &amp; Digital Tech Publication.
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="#top" className="hover:text-slate-900">
              Top
            </a>
            <a href="#about" className="hover:text-slate-900">
              About
            </a>
            <a href="#privacy-policy" className="hover:text-slate-900">
              Privacy Policy
            </a>
            <a href="#contact" className="hover:text-slate-900">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
