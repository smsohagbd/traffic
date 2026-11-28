import Link from "next/link";
import type { BlogCategory } from "@/lib/types";

export function BlogShell({
  categories,
  activeCategorySlug,
  children,
}: {
  categories: BlogCategory[];
  activeCategorySlug?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-tight text-white">
                AT
              </span>
              <span className="text-base font-bold tracking-tight text-slate-900">
                ApexTech Brief
              </span>
            </Link>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 text-sm">
            <Link
              href="/blog"
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                !activeCategorySlug
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              All Guides
            </Link>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/category/${cat.slug}`}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  activeCategorySlug === cat.slug
                    ? "bg-sky-600 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {cat.name}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div>
            <span className="font-semibold text-slate-700">ApexTech Brief</span> — Independent AI
            workflows, software reviews, and cloud engineering notes.
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/blog" className="hover:text-slate-900">
              Articles
            </Link>
            <Link href="/about" className="hover:text-slate-900">
              About
            </Link>
            <Link href="/privacy-policy" className="hover:text-slate-900">
              Privacy Policy
            </Link>
            <Link href="/contact" className="hover:text-slate-900">
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
