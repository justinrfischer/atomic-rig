-- ============================================================
-- One-Time Downloads Migration
-- ============================================================
-- Tracks $5 per-download purchases for non-subscribers.
-- Each row = one paid download credit.
-- status: 'pending' = paid but not yet exported
--         'consumed' = export completed, credit used
-- The upsell trigger queries COUNT(*) for a user; at >= 2
-- purchases the UI surfaces "just subscribe to Pro" messaging.
-- ============================================================

CREATE TABLE IF NOT EXISTS one_time_downloads (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             TEXT NOT NULL,
  avatar_id           UUID REFERENCES avatars(id) ON DELETE SET NULL,
  stripe_session_id   TEXT UNIQUE NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'consumed')),
  purchased_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  consumed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS one_time_downloads_user_id_idx
  ON one_time_downloads(user_id);

-- RLS: users can only read their own download records
ALTER TABLE one_time_downloads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own downloads"
  ON one_time_downloads FOR SELECT
  USING (user_id = auth.uid()::text);

-- Service role can insert/update (used by webhook and consume endpoint)
