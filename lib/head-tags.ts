export interface ParsedHeadTags {
  metas: Array<Record<string, string>>;
  links: Array<Record<string, string>>;
  scripts: Array<{ attrs: Record<string, string | boolean>; inline: string }>;
}

function parseAttributes(attrStr: string): Record<string, string | boolean> {
  const attrs: Record<string, string | boolean> = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attrStr)) !== null) {
    const rawName = match[1];
    if (!rawName) continue;
    const key = rawName === "http-equiv" ? "httpEquiv" : rawName === "crossorigin" ? "crossOrigin" : rawName;
    const val = match[2] ?? match[3] ?? match[4];
    attrs[key] = val === undefined ? true : val;
  }
  return attrs;
}

/**
 * Parses pasted <meta>, <link>, and <script> snippets (e.g. PopAds, Adsterra, Monetag)
 * so React 19 SSR can hoist <meta>/<link> into <head> and execute <script> tags cleanly.
 */
export function parseCustomHeadTags(rawHtml: string | null | undefined): ParsedHeadTags {
  const metas: Array<Record<string, string>> = [];
  const links: Array<Record<string, string>> = [];
  const scripts: Array<{ attrs: Record<string, string | boolean>; inline: string }> = [];

  if (!rawHtml || !rawHtml.trim()) {
    return { metas, links, scripts };
  }

  // Strip HTML comments (e.g. <!-- PopAds.net Popunder Code ... -->)
  const clean = rawHtml.replace(/<!--[\s\S]*?-->/g, "");

  const metaRe = /<meta\b([^>]*?)\/?\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRe.exec(clean)) !== null) {
    const parsed = parseAttributes(m[1] || "");
    const strAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") strAttrs[k] = v;
    }
    if (Object.keys(strAttrs).length > 0) metas.push(strAttrs);
  }

  const linkRe = /<link\b([^>]*?)\/?\s*>/gi;
  while ((m = linkRe.exec(clean)) !== null) {
    const parsed = parseAttributes(m[1] || "");
    const strAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") strAttrs[k] = v;
    }
    if (Object.keys(strAttrs).length > 0) links.push(strAttrs);
  }

  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while ((m = scriptRe.exec(clean)) !== null) {
    const parsed = parseAttributes(m[1] || "");
    const inline = (m[2] ?? "").trim();
    if (typeof parsed.src === "string" || inline.length > 0) {
      scripts.push({ attrs: parsed, inline });
    }
  }

  return { metas, links, scripts };
}
