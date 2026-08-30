-- =====================================================
-- Atomic Rig — `bits` base table
-- =====================================================
-- Purpose: Create the `bits` table, the primary store for 3D bit assets.
-- Run this in: Supabase Dashboard → Database → SQL Editor
-- Date: August 30, 2026
--
-- ⚠️  REVERSE-ENGINEERED — VERIFY BEFORE RELYING ON IT
--
-- This table was originally created by hand in the Supabase dashboard and was
-- never captured as a migration, so no authoritative DDL exists for it. Every
-- other migration in this directory that touches `bits` only ALTERs it, which
-- means applying this directory to an empty project fails.
--
-- This file reconstructs the table from three sources:
--
--   1. The six `ALTER TABLE bits ADD COLUMN` statements in the tracked
--      migrations (labels, display_order, search_vector, source,
--      generation_job_id, is_starter) — these are authoritative, since they
--      state their own types and defaults.
--   2. The INSERT payload in `app/api/upload-bit/route.ts` and the SELECT
--      column list in `app/api/bits/catalog/route.ts` — these prove a column
--      exists and roughly what it holds, but not its exact type, nullability,
--      or default.
--   3. `docs/database.md`, which documents the table as observed in production.
--
-- Consequently the COLUMN NAMES are trustworthy; the TYPES, NULLABILITY,
-- DEFAULTS, INDEXES and RLS POLICIES below are inferred and may not match the
-- live database exactly.
--
-- BEFORE TRUSTING THIS FILE, diff it against production:
--
--   select column_name, data_type, is_nullable, column_default
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'bits'
--   order by ordinal_position;
--
--   select indexname, indexdef from pg_indexes
--   where schemaname = 'public' and tablename = 'bits';
--
--   select policyname, cmd, qual, with_check from pg_policies
--   where schemaname = 'public' and tablename = 'bits';
--
-- Correct any discrepancy here, then delete this warning block. Until that has
-- been done, treat this as documentation of intent rather than as the schema.
-- =====================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS bits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- Ownership. TEXT rather than UUID because these are Clerk identifiers
  -- (`user_2abc...`). Nullable: first-party catalog bits have no uploader.
  user_id TEXT,

  -- Identity
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,

  -- Classification
  tags TEXT[] DEFAULT '{}',
  preferred_joint_types TEXT[] DEFAULT '{}',

  -- Geometry metadata
  bounding_box JSONB,
  vertex_count INTEGER,

  -- Storage. `model_path` is a Supabase Storage path such as
  -- `user-uploads:<file>`, not a bare URL — routes turn it into a signed URL
  -- at request time. See app/api/bits/catalog/route.ts.
  model_path TEXT,
  thumbnail_path TEXT,

  -- Rendering
  default_material TEXT DEFAULT 'plastic',

  -- Visibility. Uploads default to private; see app/api/upload-bit/route.ts.
  is_public BOOLEAN DEFAULT false NOT NULL,
  is_approved BOOLEAN DEFAULT true NOT NULL,

  -- Timestamps
  upload_date TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Columns added by later migrations
-- ============================================================================
-- Repeated here so a fresh database arrives at the same shape whether it
-- applies this file alone or the whole directory in order. Each is idempotent
-- and matches the type and default declared in its originating migration.

-- supabase_bit_labels_migration.sql
ALTER TABLE bits ADD COLUMN IF NOT EXISTS labels JSONB NOT NULL DEFAULT '{}';

-- supabase_ai_assistant_migration.sql
ALTER TABLE bits ADD COLUMN IF NOT EXISTS search_vector tsvector;

-- supabase_image_to_3d_migration.sql
-- NOTE: generation_job_id references image_to_3d_jobs, so that migration must
-- run first if you want the foreign key. Left out here to keep this file
-- standalone; supabase_image_to_3d_migration.sql adds it with the FK intact.
ALTER TABLE bits ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'upload';

-- supabase_starter_bits_migration.sql
ALTER TABLE bits ADD COLUMN IF NOT EXISTS is_starter BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE bits ADD COLUMN IF NOT EXISTS display_order INT DEFAULT 0 NOT NULL;

-- ============================================================================
-- Indexes
-- ============================================================================
-- Inferred from query patterns in app/api/bits/catalog/route.ts and
-- app/api/admin/starter-bits/. Verify against pg_indexes before relying on the
-- set being complete or minimal.

CREATE INDEX IF NOT EXISTS idx_bits_user_id  ON bits(user_id);
CREATE INDEX IF NOT EXISTS idx_bits_category ON bits(category);
CREATE INDEX IF NOT EXISTS idx_bits_tags     ON bits USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_bits_labels   ON bits USING GIN(labels);
CREATE INDEX IF NOT EXISTS idx_bits_search   ON bits USING GIN(search_vector);

-- The catalog route filters on is_starter and orders by display_order then
-- upload_date; this composite covers that path.
CREATE INDEX IF NOT EXISTS idx_bits_starter
  ON bits(is_starter, display_order, upload_date DESC)
  WHERE is_starter = true;

-- ============================================================================
-- Row Level Security
-- ============================================================================
-- Server routes use the service-role key and bypass RLS entirely, scoping
-- their queries explicitly instead. These policies therefore only govern
-- direct client access with the publishable key.

ALTER TABLE bits ENABLE ROW LEVEL SECURITY;

-- Public and starter bits are readable by anyone.
DROP POLICY IF EXISTS "Public bits are readable by anyone" ON bits;
CREATE POLICY "Public bits are readable by anyone"
  ON bits FOR SELECT
  USING (is_public = true OR is_starter = true);

-- Owners can read their own bits regardless of visibility.
DROP POLICY IF EXISTS "Users can read their own bits" ON bits;
CREATE POLICY "Users can read their own bits"
  ON bits FOR SELECT
  USING (user_id = auth.jwt() ->> 'sub');

-- Owners can modify their own bits.
DROP POLICY IF EXISTS "Users can update their own bits" ON bits;
CREATE POLICY "Users can update their own bits"
  ON bits FOR UPDATE
  USING (user_id = auth.jwt() ->> 'sub');

DROP POLICY IF EXISTS "Users can delete their own bits" ON bits;
CREATE POLICY "Users can delete their own bits"
  ON bits FOR DELETE
  USING (user_id = auth.jwt() ->> 'sub');

-- ============================================================================
-- Legacy note
-- ============================================================================
-- supabase_schema.sql creates `bit_library`, an earlier design this table
-- superseded. No application code queries `bit_library` — `.from('bit_library')`
-- appears nowhere. It is retained only as a record of the original schema.
