-- Exact client-side latency: ms from gate start until window.location.replace() was called.
ALTER TABLE visits ADD COLUMN redirect_started_ms INTEGER;
