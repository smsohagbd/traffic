import { env } from "cloudflare:workers";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  createBlogCategory,
  createBlogPost,
  deleteBlogCategory,
  deleteBlogPost,
  listBlogCategories,
  listBlogPosts,
  updateBlogPost,
} from "@/lib/blog-db";

export async function GET() {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [categories, posts] = await Promise.all([
    listBlogCategories(workerEnv.DB),
    listBlogPosts(workerEnv.DB, { publishedOnly: false, limit: 100 }),
  ]);

  return Response.json({ categories, posts }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, any>;
    if (body.kind === "category") {
      const category = await createBlogCategory(workerEnv.DB, {
        name: String(body.name ?? ""),
        slug: typeof body.slug === "string" ? body.slug : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        accentColor: typeof body.accentColor === "string" ? body.accentColor : undefined,
      });
      return Response.json({ ok: true, category }, { status: 201 });
    }

    const post = await createBlogPost(workerEnv.DB, {
      title: String(body.title ?? ""),
      slug: typeof body.slug === "string" ? body.slug : undefined,
      categoryId: String(body.categoryId ?? ""),
      excerpt: String(body.excerpt ?? ""),
      content: String(body.content ?? ""),
      authorName: typeof body.authorName === "string" ? body.authorName : undefined,
      readMinutes: typeof body.readMinutes === "number" ? body.readMinutes : undefined,
      coverBadge: typeof body.coverBadge === "string" ? body.coverBadge : undefined,
      ctaButtons: body.ctaButtons,
      isPublished: typeof body.isPublished === "boolean" ? body.isPublished : true,
      isFeatured: typeof body.isFeatured === "boolean" ? body.isFeatured : false,
    });
    return Response.json({ ok: true, post }, { status: 201 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create item" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, any>;
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) {
      return Response.json({ ok: false, error: "Post id is required" }, { status: 400 });
    }

    const post = await updateBlogPost(workerEnv.DB, id, {
      title: typeof body.title === "string" ? body.title : undefined,
      slug: typeof body.slug === "string" ? body.slug : undefined,
      categoryId: typeof body.categoryId === "string" ? body.categoryId : undefined,
      excerpt: typeof body.excerpt === "string" ? body.excerpt : undefined,
      content: typeof body.content === "string" ? body.content : undefined,
      authorName: typeof body.authorName === "string" ? body.authorName : undefined,
      readMinutes: typeof body.readMinutes === "number" ? body.readMinutes : undefined,
      coverBadge: typeof body.coverBadge === "string" ? body.coverBadge : undefined,
      ctaButtons: body.ctaButtons,
      isPublished: typeof body.isPublished === "boolean" ? body.isPublished : undefined,
      isFeatured: typeof body.isFeatured === "boolean" ? body.isFeatured : undefined,
    });

    if (!post) {
      return Response.json({ ok: false, error: "Post not found" }, { status: 404 });
    }
    return Response.json({ ok: true, post });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update post" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  const workerEnv = env as unknown as Env & Record<string, any>;
  if (!(await isAdminAuthenticated(workerEnv))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");
    const id = url.searchParams.get("id");
    if (!id) {
      return Response.json({ ok: false, error: "id is required" }, { status: 400 });
    }

    if (kind === "category") {
      await deleteBlogCategory(workerEnv.DB, id);
    } else {
      await deleteBlogPost(workerEnv.DB, id);
    }
    return Response.json({ ok: true, deletedId: id });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Delete failed" },
      { status: 400 }
    );
  }
}
