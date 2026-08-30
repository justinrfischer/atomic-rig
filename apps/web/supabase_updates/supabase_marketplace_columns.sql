-- =====================================================
-- Atomic Rig Marketplace — Additional Columns Migration
-- =====================================================
-- Purpose: Extend marketplace tables with platform stats, source tracking,
--          commercial use flags, subscription tier snapshots, and fingerprinting.
-- Run AFTER: supabase_marketplace_migration.sql
-- Run in: Supabase Dashboard → Database → SQL Editor
-- Date: February 2026
-- =====================================================

-- ============================================================================
-- Task 0.2 — Extend marketplace_items
-- ============================================================================

-- 0.2.1 — Platforms this listing has been validated for
--         e.g. ['vrchat-pc', 'vrchat-quest', 'generic']
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS compatible_platforms TEXT[] DEFAULT '{}';

-- 0.2.2 — Per-platform validation results computed at publish time
--         Shape: { "vrchat-pc": { rank: "Good", triCount: 42000, boneCount: 180, passed: true },
--                  "vrchat-quest": { rank: "Medium", triCount: 38000, boneCount: 180, passed: true } }
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS platform_stats JSONB;

-- 0.2.3 — Whether the asset was AI-generated or hand-crafted
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'hand-crafted'
    CHECK (source IN ('ai-generated', 'hand-crafted'));

-- 0.2.4 — Commercial use rights granted to Dev-tier buyers
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS commercial_use BOOLEAN DEFAULT TRUE;

-- 0.2.5 — Mesh fingerprint for duplicate detection
--         SHA-256 of sorted, normalised vertex positions (see lib/meshFingerprint.ts)
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS mesh_fingerprint TEXT;

-- Indexes for the new columns
CREATE INDEX IF NOT EXISTS idx_items_platforms ON marketplace_items USING GIN (compatible_platforms);
CREATE INDEX IF NOT EXISTS idx_items_source ON marketplace_items (source);
CREATE INDEX IF NOT EXISTS idx_items_fingerprint ON marketplace_items (mesh_fingerprint);

-- Full-text search column + trigger (array_to_string is not immutable so
-- GENERATED ALWAYS AS cannot be used; a trigger is the standard workaround)
ALTER TABLE marketplace_items
  ADD COLUMN IF NOT EXISTS search_vector TSVECTOR;

CREATE INDEX IF NOT EXISTS idx_items_search ON marketplace_items USING GIN (search_vector);

-- Function to recompute search_vector on insert or update
CREATE OR REPLACE FUNCTION update_marketplace_items_search_vector()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    to_tsvector('english',
      coalesce(NEW.title, '') || ' ' ||
      coalesce(NEW.description, '') || ' ' ||
      coalesce(array_to_string(NEW.tags, ' '), '')
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger fires on every insert/update so the column stays current
DROP TRIGGER IF EXISTS trg_marketplace_items_search_vector ON marketplace_items;
CREATE TRIGGER trg_marketplace_items_search_vector
  BEFORE INSERT OR UPDATE OF title, description, tags
  ON marketplace_items
  FOR EACH ROW
  EXECUTE FUNCTION update_marketplace_items_search_vector();

-- Backfill existing rows (none at this point, but safe to run)
UPDATE marketplace_items SET search_vector =
  to_tsvector('english',
    coalesce(title, '') || ' ' ||
    coalesce(description, '') || ' ' ||
    coalesce(array_to_string(tags, ' '), '')
  )
WHERE search_vector IS NULL;

-- ============================================================================
-- Task 0.2.5 — Extend marketplace_purchases
-- ============================================================================

-- Snapshot buyer's subscription tier at the moment of purchase.
-- Used for license audit and dispute resolution.
-- Values: 'free' | 'pro' | 'dev' (or whatever tier names are finalised)
ALTER TABLE marketplace_purchases
  ADD COLUMN IF NOT EXISTS subscription_tier_at_purchase TEXT;

-- ============================================================================
-- Task 0.3.1 — bit_collections: enable public reads
-- ============================================================================
-- Enable the public read policy for approved, public collections.
-- The policy is written here as a reminder; it may already exist if you
-- uncommented it in supabase_bit_collections_migration.sql.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'bit_collections'
      AND policyname = 'Public bit collections are readable'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Public bit collections are readable"
        ON bit_collections FOR SELECT
        USING (is_public = TRUE AND is_approved = TRUE)
    $policy$;
  END IF;
END
$$;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
-- Verify with:
--   SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_name = 'marketplace_items'
--   ORDER BY ordinal_position;
