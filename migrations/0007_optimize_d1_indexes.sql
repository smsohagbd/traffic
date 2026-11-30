-- Drop redundant and low-cardinality indexes on `visits` to cut D1 rows_written by ~65% per visit
DROP INDEX IF EXISTS idx_visits_ip;
DROP INDEX IF EXISTS idx_visits_fingerprint;
DROP INDEX IF EXISTS idx_visits_redirect_slug;
DROP INDEX IF EXISTS idx_visits_verdict;
DROP INDEX IF EXISTS idx_visits_ip_type;
DROP INDEX IF EXISTS idx_visits_country;
DROP INDEX IF EXISTS idx_visits_popads_site;
DROP INDEX IF EXISTS idx_visits_path;
DROP INDEX IF EXISTS idx_visits_redirect_status;
