-- =====================================================
-- Atomic Rig Marketplace — Reports Migration
-- =====================================================
-- Purpose: Add marketplace_reports table for buyer-reported listings.
-- Run AFTER: supabase_marketplace_extras.sql
-- Run in: Supabase Dashboard → Database → SQL Editor
-- Date: March 2026
-- =====================================================

CREATE TABLE IF NOT EXISTS marketplace_reports (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id   UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
  reporter_id  TEXT NOT NULL, -- Clerk user ID
  reason       TEXT NOT NULL CHECK (reason IN ('spam', 'copyright', 'inappropriate', 'other')),
  details      TEXT,
  status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'reviewed', 'dismissed')),
  reviewed_by  TEXT, -- admin Clerk user ID
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW(),

  -- One report per user per listing
  UNIQUE (reporter_id, listing_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_reports_listing ON marketplace_reports (listing_id);
CREATE INDEX IF NOT EXISTS idx_reports_status  ON marketplace_reports (status);

-- Updated_at trigger
DROP TRIGGER IF EXISTS update_marketplace_reports_updated_at ON marketplace_reports;
CREATE TRIGGER update_marketplace_reports_updated_at
  BEFORE UPDATE ON marketplace_reports
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- RLS
-- ============================================================================
ALTER TABLE marketplace_reports ENABLE ROW LEVEL SECURITY;

-- Authenticated users can insert (reporter_id must match their own userId — enforced in API)
DROP POLICY IF EXISTS "Auth users can submit reports" ON marketplace_reports;
CREATE POLICY "Auth users can submit reports"
  ON marketplace_reports FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

-- Reporters can see their own reports
DROP POLICY IF EXISTS "Reporters can view own reports" ON marketplace_reports;
CREATE POLICY "Reporters can view own reports"
  ON marketplace_reports FOR SELECT
  USING (auth.uid()::text = reporter_id);

-- No public SELECT — admin reads via service role in API route

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
