-- =====================================================
-- Atomic Rig Marketplace — Extras Migration
-- =====================================================
-- Purpose: Add listing_reviews table and terms_accepted flag to creator_accounts.
--          Also adds collections reference column to marketplace_items.
-- Run AFTER: supabase_marketplace_migration.sql + supabase_marketplace_columns.sql
-- Run in: Supabase Dashboard → Database → SQL Editor
-- Date: February 2026
-- =====================================================

-- ============================================================================
-- Task 0.4.1 — terms_accepted on creator_accounts
-- ============================================================================
-- The existing creator_accounts table (from supabase_marketplace_migration.sql)
-- is missing a terms_accepted field. Add it now.

ALTER TABLE creator_accounts
  ADD COLUMN IF NOT EXISTS terms_accepted BOOLEAN DEFAULT FALSE;

ALTER TABLE creator_accounts
  ADD COLUMN IF NOT EXISTS payout_enabled BOOLEAN DEFAULT FALSE;

-- ============================================================================
-- Task 0.4.2 — listing_reviews table
-- ============================================================================
-- Required: buyers review listings they have purchased.
-- Schema exists early so Phase 6 API routes don't need a separate migration.

CREATE TABLE IF NOT EXISTS listing_reviews (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- References
  listing_id   UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
  purchase_id  UUID NOT NULL REFERENCES marketplace_purchases(id) ON DELETE CASCADE,
  reviewer_id  TEXT NOT NULL, -- Clerk user ID

  -- Content
  rating   INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT,

  -- Trust signals
  is_verified_purchase BOOLEAN DEFAULT FALSE,

  -- Moderation
  moderation_status TEXT DEFAULT 'approved'
    CHECK (moderation_status IN ('approved', 'pending', 'rejected')),
  moderation_reason TEXT,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- One review per purchase
  UNIQUE (purchase_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_reviews_listing  ON listing_reviews (listing_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer ON listing_reviews (reviewer_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status   ON listing_reviews (moderation_status);

-- Updated_at trigger (re-uses the global helper from the main schema)
DROP TRIGGER IF EXISTS update_listing_reviews_updated_at ON listing_reviews;
CREATE TRIGGER update_listing_reviews_updated_at
  BEFORE UPDATE ON listing_reviews
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- RLS
-- ============================================================================
ALTER TABLE listing_reviews ENABLE ROW LEVEL SECURITY;

-- Anyone can read approved reviews
DROP POLICY IF EXISTS "Anyone can view approved reviews" ON listing_reviews;
CREATE POLICY "Anyone can view approved reviews"
  ON listing_reviews FOR SELECT
  USING (moderation_status = 'approved');

-- Buyers can read their own reviews regardless of status
DROP POLICY IF EXISTS "Reviewers can view their own reviews" ON listing_reviews;
CREATE POLICY "Reviewers can view their own reviews"
  ON listing_reviews FOR SELECT
  USING (auth.uid()::text = reviewer_id);

-- Verified buyers can submit reviews (insert via service role only — see API route)
-- INSERT is handled by service role in the API; no permissive RLS insert policy here.

-- Reviewers can update their own review text/rating (re-submitting)
DROP POLICY IF EXISTS "Reviewers can update their own reviews" ON listing_reviews;
CREATE POLICY "Reviewers can update their own reviews"
  ON listing_reviews FOR UPDATE
  USING (auth.uid()::text = reviewer_id);

-- ============================================================================
-- Cached average rating on marketplace_items
-- ============================================================================
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS average_rating DECIMAL(3, 2);

ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS review_count INTEGER DEFAULT 0;

-- Function: recompute average rating after a review insert/update
CREATE OR REPLACE FUNCTION update_listing_rating()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE marketplace_items
  SET
    average_rating = (
      SELECT AVG(rating)::DECIMAL(3,2)
      FROM listing_reviews
      WHERE listing_id = NEW.listing_id
        AND moderation_status = 'approved'
    ),
    review_count = (
      SELECT COUNT(*)
      FROM listing_reviews
      WHERE listing_id = NEW.listing_id
        AND moderation_status = 'approved'
    )
  WHERE id = NEW.listing_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_listing_rating_trigger ON listing_reviews;
CREATE TRIGGER update_listing_rating_trigger
  AFTER INSERT OR UPDATE ON listing_reviews
  FOR EACH ROW
  EXECUTE FUNCTION update_listing_rating();

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
