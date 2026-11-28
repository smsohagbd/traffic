"use client";

import { useState } from "react";
import type { BlogCategory, BlogPost } from "@/lib/types";
import { CtaButtonGroup } from "./CtaButtonGroup";

function parseButtonsSafe(rawJson: string | null | undefined) {
  if (!rawJson) return [];
  try {
    const arr = JSON.parse(rawJson);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function ExpandablePostContent({
  post,
  defaultExpanded,
  customTagParams,
  renderedBody,
}: {
  post: BlogPost;
  defaultExpanded: boolean;
  customTagParams: string;
  renderedBody: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const buttons = parseButtonsSafe(post.cta_buttons_json);

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
        >
          {expanded ? "Hide Full Guide ▲" : "Read Full Guide ▼"}
        </button>
        {buttons.length > 0 && !expanded && (
          <span className="text-xs text-slate-500">
            {buttons.length} resource {buttons.length === 1 ? "link" : "links"} inside
          </span>
        )}
      </div>

      {expanded && (
        <div className="border-t border-slate-100 pt-4">
          <CtaButtonGroup
            buttons={buttons}
            postSlug={post.slug}
            customTagParams={customTagParams}
          />
          <div className="mt-2">{renderedBody}</div>
        </div>
      )}
    </div>
  );
}
