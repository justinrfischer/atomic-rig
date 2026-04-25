-- Starter Bit Collections Migration
-- Adds is_starter and display_order columns to bit_collections so the admin
-- can flag their own collections as "starter" content that gets seeded into
-- new user accounts during onboarding.
--
-- Run this in Supabase SQL Editor after supabase_bit_collections_migration.sql

ALTER TABLE bit_collections
  ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0;

-- Fast lookup for the public catalog route
CREATE INDEX IF NOT EXISTS idx_bit_collections_is_starter
  ON bit_collections(display_order, created_at)
  WHERE is_starter = true;
