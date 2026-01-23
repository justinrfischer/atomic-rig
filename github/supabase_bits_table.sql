-- =====================================================
-- RoboMill Bits Table Migration
-- =====================================================
-- Purpose: Store user-uploaded custom bits (3D models)
-- Run this in: Supabase Dashboard → Database → SQL Editor
-- =====================================================

-- Create bits table
CREATE TABLE IF NOT EXISTS bits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  model_path TEXT NOT NULL,
  thumbnail_path TEXT,
  category TEXT,
  tags TEXT[],
  preferred_joint_types TEXT[],
  bounding_box JSONB,
  vertex_count INTEGER,
  default_material TEXT DEFAULT 'plastic',
  upload_date TIMESTAMPTZ DEFAULT NOW(),
  is_public BOOLEAN DEFAULT FALSE,
  is_approved BOOLEAN DEFAULT TRUE,
  UNIQUE(user_id, name)
);

-- Enable Row Level Security
ALTER TABLE bits ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can view their own bits or public bits
CREATE POLICY "Users can view their own bits"
  ON bits FOR SELECT
  USING (auth.uid()::text = user_id OR is_public = true);

-- RLS Policy: Users can insert their own bits
CREATE POLICY "Users can insert their own bits"
  ON bits FOR INSERT
  WITH CHECK (auth.uid()::text = user_id);

-- RLS Policy: Users can update their own bits
CREATE POLICY "Users can update their own bits"
  ON bits FOR UPDATE
  USING (auth.uid()::text = user_id);

-- RLS Policy: Users can delete their own bits
CREATE POLICY "Users can delete their own bits"
  ON bits FOR DELETE
  USING (auth.uid()::text = user_id);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_bits_user_id ON bits(user_id);
CREATE INDEX IF NOT EXISTS idx_bits_category ON bits(category);
CREATE INDEX IF NOT EXISTS idx_bits_is_public ON bits(is_public);
CREATE INDEX IF NOT EXISTS idx_bits_upload_date ON bits(upload_date DESC);

-- =====================================================
-- MANUAL INSTRUCTIONS FOR USER:
-- =====================================================
-- 1. Open Supabase Dashboard: https://supabase.com/dashboard
-- 2. Select your project
-- 3. Navigate to: Database → SQL Editor
-- 4. Click "New Query"
-- 5. Paste this entire SQL script
-- 6. Click "Run" to execute
-- 7. Verify success in Table Editor (should see "bits" table)
-- =====================================================
