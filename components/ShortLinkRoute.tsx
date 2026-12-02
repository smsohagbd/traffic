import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RedirectScreen } from "@/components/RedirectScreen";
import { renderSinglePageSite } from "@/components/SinglePageServer";
import { getRedirectLinkBySlug, getRedirectSettings } from "@/lib/redirects-db";

export async function getShortLinkMetadata(
  db: D1Database,
  shortSlug: string
): Promise<Metadata> {
  const [link, settings] = await Promise.all([
    getRedirectLinkBySlug(db, shortSlug),
    getRedirectSettings(db),
  ]);

  if (link && (!settings.globalEnabled || link.is_active !== 1 || link.redirect_enabled !== 1)) {
    return {
      title: "ApexTech Brief — AI Workflows, Cloud & Modern Software Guides",
      description:
        "Independent software comparisons, AI productivity guides, and cloud infrastructure checklists.",
      referrer: "strict-origin-when-cross-origin",
    };
  }

  return {
    title: "Redirecting...",
    description: "Please wait while we verify your connection.",
    referrer: "strict-origin-when-cross-origin",
    icons: { icon: "data:," },
  };
}

export async function renderShortLinkRoute(
  db: D1Database,
  shortSlug: string,
  preferredPostSlug?: string
) {
  const [link, settings] = await Promise.all([
    getRedirectLinkBySlug(db, shortSlug),
    getRedirectSettings(db),
  ]);

  if (!link) {
    // Unknown slug can never resolve to a destination; render 404 instead of a stuck gate.
    notFound();
  }

  // When redirect is disabled/paused for this link (or master redirects off),
  // render the full single-page publication cleanly with passive logging and zero redirect.
  if (!settings.globalEnabled || link.is_active !== 1 || link.redirect_enabled !== 1) {
    return renderSinglePageSite(db, {
      focusedSlug: preferredPostSlug || link.blog_post_slug,
      passiveLogSlug: link.slug,
      customTagOverride: link.custom_tag_params || settings.customTagParams,
    });
  }

  return <RedirectScreen slug={shortSlug} />;
}
