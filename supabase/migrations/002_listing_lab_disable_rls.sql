-- Lab tables are written only from Next.js API routes (service role).
-- If RLS is enabled with no policies, inserts fail with:
-- "new row violates row-level security policy"
--
-- Run this after 001_listing_lab.sql (safe to re-run).

alter table listing_sessions disable row level security;
alter table listing_runs disable row level security;
alter table credit_balances disable row level security;
alter table stripe_webhook_events disable row level security;
