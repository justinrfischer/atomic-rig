-- Bit Collections Migration
-- Creates the bit_collections table for storing reusable groups of bits
-- that sit between individual bits and full avatars in the hierarchy.
--
-- Example: A "Mech Hand" collection with 15+ bits across all finger bones
--
-- Run this in Supabase SQL Editor

-- Create bit_collections table
CREATE TABLE IF NOT EXISTS bit_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  data JSONB NOT NULL,                -- Full BitCollectionSchema (version, bits, rootBone, etc.)
  thumbnail_url TEXT,
  root_bone TEXT,                     -- Topmost bone for querying/filtering
  tags TEXT[] DEFAULT '{}',
  bit_count INTEGER DEFAULT 0,        -- Denormalized for fast listing
  is_public BOOLEAN DEFAULT false,    -- Phase 2: sharing
  is_approved BOOLEAN DEFAULT true,   -- Phase 2: moderation
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Each user's collections must have unique names
  UNIQUE(user_id, name)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_bit_collections_user_id ON bit_collections(user_id);
CREATE INDEX IF NOT EXISTS idx_bit_collections_root_bone ON bit_collections(root_bone);
CREATE INDEX IF NOT EXISTS idx_bit_collections_public ON bit_collections(is_public) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_bit_collections_tags ON bit_collections USING GIN(tags);

-- Enable Row Level Security
ALTER TABLE bit_collections ENABLE ROW LEVEL SECURITY;

-- RLS Policies (drop first to make migration idempotent)

DROP POLICY IF EXISTS "Users can read own bit collections" ON bit_collections;
CREATE POLICY "Users can read own bit collections"
  ON bit_collections
  FOR SELECT
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

DROP POLICY IF EXISTS "Users can create own bit collections" ON bit_collections;
CREATE POLICY "Users can create own bit collections"
  ON bit_collections
  FOR INSERT
  WITH CHECK (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

DROP POLICY IF EXISTS "Users can update own bit collections" ON bit_collections;
CREATE POLICY "Users can update own bit collections"
  ON bit_collections
  FOR UPDATE
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

DROP POLICY IF EXISTS "Users can delete own bit collections" ON bit_collections;
CREATE POLICY "Users can delete own bit collections"
  ON bit_collections
  FOR DELETE
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

-- Phase 2: Public collections readable by all authenticated users
-- DROP POLICY IF EXISTS "Public bit collections are readable" ON bit_collections;
-- CREATE POLICY "Public bit collections are readable"
--   ON bit_collections
--   FOR SELECT
--   USING (is_public = true AND is_approved = true);

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_bit_collections_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bit_collections_updated_at ON bit_collections;
CREATE TRIGGER bit_collections_updated_at
  BEFORE UPDATE ON bit_collections
  FOR EACH ROW
  EXECUTE FUNCTION update_bit_collections_updated_at();
