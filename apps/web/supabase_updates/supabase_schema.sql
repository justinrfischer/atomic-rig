-- Atomic Rig Database Schema
-- Run this in Supabase SQL Editor: https://lnxxybtbqvpiugcamoqp.supabase.co/project/_/sql

-- ============================================================================
-- 1. AVATARS TABLE
-- ============================================================================
-- Stores user-created avatars with their bit placements and configurations

CREATE TABLE IF NOT EXISTS avatars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL, -- Clerk user ID
  name TEXT NOT NULL,
  description TEXT,
  data JSONB NOT NULL, -- Complete avatar state (placedBits array)
  thumbnail_url TEXT,
  is_public BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast user lookups
CREATE INDEX idx_avatars_user_id ON avatars(user_id);
CREATE INDEX idx_avatars_created_at ON avatars(created_at DESC);
CREATE INDEX idx_avatars_public ON avatars(is_public) WHERE is_public = true;

-- Updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_avatars_updated_at
  BEFORE UPDATE ON avatars
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 2. BIT_LIBRARY TABLE
-- ============================================================================
-- Metadata for all available 3D bits (models)

CREATE TABLE IF NOT EXISTS bit_library (
  id TEXT PRIMARY KEY, -- e.g., 'damaged-helmet', 'robot-head-01'
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- 'heads', 'torsos', 'arms', 'legs', etc.
  description TEXT,
  tags TEXT[] DEFAULT '{}', -- e.g., ['robot', 'mech', 'damaged']
  model_url TEXT NOT NULL, -- URL to .glb file
  thumbnail_url TEXT,
  attachment_points TEXT[] DEFAULT '{}', -- e.g., ['top', 'bottom', 'left', 'right']
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for searching and filtering
CREATE INDEX idx_bit_library_category ON bit_library(category);
CREATE INDEX idx_bit_library_tags ON bit_library USING GIN(tags);
CREATE INDEX idx_bit_library_active ON bit_library(is_active) WHERE is_active = true;

CREATE TRIGGER update_bit_library_updated_at
  BEFORE UPDATE ON bit_library
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 3. COLLECTIONS TABLE (Optional - for organizing avatars)
-- ============================================================================
-- User collections for organizing avatars

CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL, -- Clerk user ID
  name TEXT NOT NULL,
  description TEXT,
  avatar_ids UUID[] DEFAULT '{}', -- Array of avatar IDs
  is_public BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_collections_user_id ON collections(user_id);

CREATE TRIGGER update_collections_updated_at
  BEFORE UPDATE ON collections
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE avatars ENABLE ROW LEVEL SECURITY;
ALTER TABLE bit_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;

-- Avatars Policies
-- Users can read their own avatars + public avatars
CREATE POLICY "Users can view their own avatars"
  ON avatars FOR SELECT
  USING (auth.jwt() ->> 'sub' = user_id OR is_public = true);

-- Users can insert their own avatars
CREATE POLICY "Users can create their own avatars"
  ON avatars FOR INSERT
  WITH CHECK (auth.jwt() ->> 'sub' = user_id);

-- Users can update their own avatars
CREATE POLICY "Users can update their own avatars"
  ON avatars FOR UPDATE
  USING (auth.jwt() ->> 'sub' = user_id);

-- Users can delete their own avatars
CREATE POLICY "Users can delete their own avatars"
  ON avatars FOR DELETE
  USING (auth.jwt() ->> 'sub' = user_id);

-- Bit Library Policies (read-only for users, managed by admin)
-- Everyone can read active bits
CREATE POLICY "Anyone can view active bits"
  ON bit_library FOR SELECT
  USING (is_active = true);

-- Collections Policies
CREATE POLICY "Users can view their own collections"
  ON collections FOR SELECT
  USING (auth.jwt() ->> 'sub' = user_id OR is_public = true);

CREATE POLICY "Users can create their own collections"
  ON collections FOR INSERT
  WITH CHECK (auth.jwt() ->> 'sub' = user_id);

CREATE POLICY "Users can update their own collections"
  ON collections FOR UPDATE
  USING (auth.jwt() ->> 'sub' = user_id);

CREATE POLICY "Users can delete their own collections"
  ON collections FOR DELETE
  USING (auth.jwt() ->> 'sub' = user_id);

-- ============================================================================
-- 5. SEED DATA - Initial Bit Library
-- ============================================================================
-- Add your existing bits from bitCatalog.ts

INSERT INTO bit_library (id, name, category, description, tags, model_url, is_active) VALUES
  ('damaged-helmet', 'Damaged Helmet', 'heads', 'A battle-worn helmet', ARRAY['helmet', 'damaged', 'armor'], '/models/bits/damaged-helmet.glb', true)
ON CONFLICT (id) DO NOTHING;

-- Add more bits as needed

-- ============================================================================
-- 6. HELPER VIEWS (Optional)
-- ============================================================================

-- View for public avatars with user info
CREATE OR REPLACE VIEW public_avatars AS
SELECT 
  a.id,
  a.user_id,
  a.name,
  a.description,
  a.thumbnail_url,
  a.created_at,
  a.updated_at
FROM avatars a
WHERE a.is_public = true
ORDER BY a.created_at DESC;

-- View for bit categories
CREATE OR REPLACE VIEW bit_categories AS
SELECT DISTINCT category, COUNT(*) as count
FROM bit_library
WHERE is_active = true
GROUP BY category
ORDER BY category;

-- ============================================================================
-- DONE! 
-- ============================================================================
-- Next steps:
-- 1. Test database connection from Next.js
-- 2. Create API routes for CRUD operations
-- 3. Update avatarStore to persist to Supabase
-- 4. Add loading/saving UI in the editor
