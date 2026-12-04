-- Home portal (adult-friendly link directory) configuration.
-- Stores a JSON blob: { heading, description, links: [{label,url}], adCode }.
-- Empty string = use built-in defaults.
ALTER TABLE redirect_settings ADD COLUMN portal_config_json TEXT NOT NULL DEFAULT '';
