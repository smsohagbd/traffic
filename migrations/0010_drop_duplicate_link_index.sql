-- redirect_links.slug is already UNIQUE (sqlite_autoindex_redirect_links_2), so
-- idx_redirect_links_slug is a duplicate b-tree. Dropping it removes one index write
-- from every recordRedirectLinkHit UPDATE (once per visit).
DROP INDEX IF EXISTS idx_redirect_links_slug;
