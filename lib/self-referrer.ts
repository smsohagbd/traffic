/**
 * Domain-agnostic "self referral" SQL fragment.
 *
 * The dashboard groups/filters referrers and treats hits whose referrer is the site's
 * own origin as "(direct / no referrer)". We must not hardcode a domain, so the caller
 * passes the current request host and we build a LIKE pattern for it (with and without
 * a leading "www."). Returns the SQL fragment plus the bind values in order.
 */
export function buildSelfReferrerCondition(selfHost?: string | null): {
  fragment: string;
  binds: string[];
} {
  const host = (selfHost ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "");

  if (!host) {
    return { fragment: "(referrer IS NULL OR referrer = '')", binds: [] };
  }

  const bare = host.replace(/^www\./, "");
  return {
    fragment: "(referrer IS NULL OR referrer = '' OR referrer LIKE ? OR referrer LIKE ?)",
    binds: [`%://${bare}/%`, `%://www.${bare}/%`],
  };
}
