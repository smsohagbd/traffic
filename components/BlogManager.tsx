"use client";

import { useCallback, useEffect, useState } from "react";
import type { BlogCategory, BlogCtaButton, BlogPost, CtaReferrerMode } from "@/lib/types";

function parseCtaSafe(raw: string | null | undefined): BlogCtaButton[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as BlogCtaButton[]) : [];
  } catch {
    return [];
  }
}

function emptyButton(): BlogCtaButton {
  return {
    label: "",
    url: "",
    style: "primary",
    subtext: "",
    appendSiteTag: true,
    referrerMode: "origin",
  };
}

export function BlogManager({
  origin,
  refreshTick = 0,
}: {
  origin: string;
  refreshTick?: number;
}) {
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Category quick create
  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);

  // Post editor modal/drawer state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [authorName, setAuthorName] = useState("Editorial Team");
  const [readMinutes, setReadMinutes] = useState(4);
  const [coverBadge, setCoverBadge] = useState("Featured Guide");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [ctaButtons, setCtaButtons] = useState<BlogCtaButton[]>([]);
  const [savingPost, setSavingPost] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const fetchBlog = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/admin/blog", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        categories?: BlogCategory[];
        posts?: BlogPost[];
      };
      if (data.categories) setCategories(data.categories);
      if (data.posts) setPosts(data.posts);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBlog(false);
  }, [fetchBlog]);

  useEffect(() => {
    if (refreshTick > 0) void fetchBlog(true);
  }, [refreshTick, fetchBlog]);

  const toast = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const openNewPostEditor = () => {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setCategoryId(categories[0]?.id || "");
    setAuthorName("Editorial Team");
    setReadMinutes(4);
    setCoverBadge("Featured Guide");
    setExcerpt("");
    setContent("## Overview\n\nWrite clear, helpful insights here...\n\n- Key takeaway 1\n- Key takeaway 2");
    setIsPublished(true);
    setIsFeatured(false);
    setCtaButtons([emptyButton()]);
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const openEditPost = (post: BlogPost) => {
    setEditingId(post.id);
    setTitle(post.title);
    setSlug(post.slug);
    setCategoryId(post.category_id);
    setAuthorName(post.author_name || "Editorial Team");
    setReadMinutes(post.read_minutes || 4);
    setCoverBadge(post.cover_badge || "");
    setExcerpt(post.excerpt);
    setContent(post.content);
    setIsPublished(post.is_published === 1);
    setIsFeatured(post.is_featured === 1);
    setCtaButtons(parseCtaSafe(post.cta_buttons_json));
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPost(true);
    setErrorMsg(null);
    try {
      const cleanButtons = ctaButtons.filter((b) => b.label.trim() || b.url.trim());
      const res = await fetch("/api/admin/blog", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId ?? undefined,
          title,
          slug,
          categoryId,
          authorName,
          readMinutes,
          coverBadge,
          excerpt,
          content,
          isPublished,
          isFeatured,
          ctaButtons: cleanButtons,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; post?: BlogPost; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Failed to save blog post.");
        return;
      }
      setEditorOpen(false);
      toast(editingId ? `Updated /${data.post?.slug}` : `Created /${data.post?.slug}`);
      void fetchBlog(true);
    } catch {
      setErrorMsg("Network error saving blog post.");
    } finally {
      setSavingPost(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setCreatingCat(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/blog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "category", name: catName, slug: catSlug }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Could not create category.");
        return;
      }
      setCatName("");
      setCatSlug("");
      toast("Category created.");
      void fetchBlog(true);
    } finally {
      setCreatingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: BlogCategory) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    const res = await fetch(`/api/admin/blog?kind=category&id=${encodeURIComponent(cat.id)}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      setErrorMsg(data.error || "Could not delete category.");
      return;
    }
    toast(`Deleted category ${cat.name}`);
    void fetchBlog(true);
  };

  const handleDeletePost = async (post: BlogPost) => {
    if (!window.confirm(`Delete post "/${post.slug}"?`)) return;
    await fetch(`/api/admin/blog?id=${encodeURIComponent(post.id)}`, { method: "DELETE" });
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    toast(`Deleted /${post.slug}`);
  };

  const togglePostPublish = async (post: BlogPost) => {
    const nextPub = post.is_published !== 1;
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, is_published: nextPub ? 1 : 0 } : p))
    );
    await fetch("/api/admin/blog", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, isPublished: nextPub }),
    });
  };

  const copyPostUrl = async (postSlug: string) => {
    const base =
      origin && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(origin)
        ? origin
        : "https://cashpilotshub.com";
    try {
      await navigator.clipboard.writeText(`${base}/#${postSlug}`);
      setCopiedSlug(postSlug);
      window.setTimeout(() => setCopiedSlug(null), 1500);
    } catch {}
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-white">
            Editorial Blog & Smartlink CTA Buttons CMS
          </h2>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
            {categories.length} Categories • {posts.length} Posts
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewPostEditor}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            + New Blog Post
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            {expanded ? "Hide Blog CMS ▲" : "Show Blog CMS ▼"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {expanded && (
        <div className="space-y-4 border-t border-slate-800 pt-4">
          {/* Categories & Quick Add */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Categories:
              </span>
              {categories.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                >
                  <span>{c.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    /{c.slug} ({c.post_count ?? 0})
                  </span>
                  {(c.post_count ?? 0) === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(c)}
                      className="text-slate-500 hover:text-rose-400"
                      title="Delete empty category"
                    >
                      ✕
                    </button>
                  )}
                </span>
              ))}
            </div>

            <form onSubmit={handleCreateCategory} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="New category name..."
                className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
              />
              <input
                type="text"
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                placeholder="slug (optional)"
                className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={creatingCat || !catName.trim()}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-40"
              >
                + Add Category
              </button>
            </form>
          </div>

          {/* Post Editor Form */}
          {editorOpen && (
            <form
              onSubmit={handleSavePost}
              className="space-y-4 rounded-xl border border-sky-500/35 bg-slate-950/90 p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  {editingId ? `Edit Post (/${slug})` : "Create New Editorial Blog Post"}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400">Post Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Top AI Assistants & Workflow Tools in 2026"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">
                    URL Slug * (opens at /{slug || "top-ai"})
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="top-ai"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Category *</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] text-slate-400">Author</label>
                  <input
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Cover Badge</label>
                  <input
                    type="text"
                    value={coverBadge}
                    onChange={(e) => setCoverBadge(e.target.value)}
                    placeholder="Editor's Pick • 2026"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Read Minutes</label>
                  <input
                    type="number"
                    min={1}
                    max={45}
                    value={readMinutes}
                    onChange={(e) => setReadMinutes(Number(e.target.value || 4))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={isPublished}
                      onChange={(e) => setIsPublished(e.target.checked)}
                    />
                    Published (publicly visible)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                    />
                    Featured on Homepage
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400">Excerpt / Summary</label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400">
                  Article Body (supports ## Headings, **bold**, - bullet lists)
                </label>
                <textarea
                  rows={7}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-500"
                />
              </div>

              {/* Real Smartlink CTA Buttons Builder */}
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white">
                      Real Smartlink CTA Buttons (clicked by human readers inside /{slug || "post"})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Blog posts never auto-redirect. Real users click these genuine buttons;{" "}
                      &quot;Full Post URL&quot; sends{" "}
                      <code className="text-sky-300">Referer: https://your-site/{slug || "top-ai"}</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCtaButtons((prev) => [...prev, emptyButton()])}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                  >
                    + Add CTA Button
                  </button>
                </div>

                {ctaButtons.map((btn, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2.5 rounded-lg border border-slate-800 bg-slate-950 p-3 lg:grid-cols-12"
                  >
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] text-slate-400">Button Label</label>
                      <input
                        type="text"
                        value={btn.label}
                        onChange={(e) =>
                          setCtaButtons((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                        placeholder="Get Started Free →"
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="lg:col-span-4">
                      <label className="block text-[10px] text-slate-400">Smartlink URL</label>
                      <input
                        type="url"
                        value={btn.url}
                        onChange={(e) =>
                          setCtaButtons((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item))
                          )
                        }
                        placeholder="https://your-smartlink-url.com/..."
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[10px] text-slate-400">Color & Referrer</label>
                      <div className="mt-1 flex gap-1.5">
                        <select
                          value={btn.style}
                          onChange={(e) =>
                            setCtaButtons((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      style: e.target.value as BlogCtaButton["style"],
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-1/2 rounded border border-slate-700 bg-slate-900 px-1.5 py-1.5 text-[11px] text-white"
                        >
                          <option value="primary">Blue</option>
                          <option value="emerald">Green</option>
                          <option value="dark">Dark</option>
                        </select>
                        <select
                          value={btn.referrerMode || "origin"}
                          onChange={(e) =>
                            setCtaButtons((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, referrerMode: e.target.value as CtaReferrerMode }
                                  : item
                              )
                            )
                          }
                          className="w-1/2 rounded border border-slate-700 bg-slate-900 px-1.5 py-1.5 text-[11px] text-white"
                        >
                          <option value="origin">Homepage Referer</option>
                          <option value="post">Full URL</option>
                          <option value="none">No Referrer</option>
                        </select>
                      </div>
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[10px] text-slate-400">Note / Subtext</label>
                      <input
                        type="text"
                        value={btn.subtext ?? ""}
                        onChange={(e) =>
                          setCtaButtons((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, subtext: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Optional caption"
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2 lg:col-span-1">
                      <label className="flex items-center gap-1 text-[10px] text-slate-300" title="Append Own Website Tags">
                        <input
                          type="checkbox"
                          checked={btn.appendSiteTag !== false}
                          onChange={(e) =>
                            setCtaButtons((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, appendSiteTag: e.target.checked } : item
                              )
                            )
                          }
                        />
                        Tag
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setCtaButtons((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingPost}
                  className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {savingPost ? "Saving..." : editingId ? "Save Changes" : "Publish Blog Post"}
                </button>
              </div>
            </form>
          )}

          {/* Posts Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">
            <table className="w-full min-w-[840px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Post URL</th>
                  <th className="px-4 py-2.5">Title & Category</th>
                  <th className="px-4 py-2.5">Smartlink CTA Buttons</th>
                  <th className="px-4 py-2.5 text-right">Views / CTA Clicks (CTR)</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading && posts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                      Loading blog posts...
                    </td>
                  </tr>
                ) : posts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                      No posts yet. Click &quot;+ New Blog Post&quot; to publish your first article.
                    </td>
                  </tr>
                ) : (
                  posts.map((post) => {
                    const buttons = parseCtaSafe(post.cta_buttons_json);
                    const ctr =
                      post.views_count > 0
                        ? Math.round((post.cta_clicks_count / post.views_count) * 100)
                        : 0;
                    return (
                      <tr key={post.id} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3 align-top">
                          <div className="font-mono font-semibold text-sky-300">/#{post.slug}</div>
                          <div className="mt-1 flex gap-1.5">
                            <a
                              href={`/#${post.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800"
                            >
                              Open ↗
                            </a>
                            <button
                              type="button"
                              onClick={() => void copyPostUrl(post.slug)}
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                            >
                              {copiedSlug === post.slug ? "Copied ✓" : "Copy"}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-white">{post.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {post.category_name || post.category_id}
                            {post.is_featured === 1 && " • ★ Featured"}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          {buttons.length === 0 ? (
                            <span className="text-slate-500">No CTA buttons</span>
                          ) : (
                            <div className="space-y-1">
                              {buttons.map((b, i) => (
                                <div key={i} className="max-w-[240px] truncate text-[11px] text-slate-300">
                                  <span className="text-emerald-300">{b.label}</span>{" "}
                                  <span className="font-mono text-[10px] text-slate-500">
                                    → {b.url}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right align-top font-mono">
                          <span className="text-slate-200">{post.views_count}</span>
                          {" / "}
                          <span className="text-emerald-400">{post.cta_clicks_count}</span>{" "}
                          <span className="text-slate-400">({ctr}%)</span>
                        </td>
                        <td className="px-4 py-3 text-center align-top">
                          <button
                            type="button"
                            onClick={() => void togglePostPublish(post)}
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              post.is_published === 1
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : "border-slate-700 bg-slate-800 text-slate-400"
                            }`}
                          >
                            {post.is_published === 1 ? "PUBLISHED" : "DRAFT"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditPost(post)}
                              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-white hover:bg-slate-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(post)}
                              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
