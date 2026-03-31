-- Starter Avatars Migration
-- Adds is_starter and display_order columns to avatars so the admin can flag
-- their own avatars as "starter" content that gets seeded into new user
-- accounts during onboarding.
--
-- Run this in Supabase SQL Editor after supabase_schema.sql

ALTER TABLE avatars
  ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0;

-- Fast lookup for the public catalog route
CREATE INDEX IF NOT EXISTS idx_avatars_is_starter
  ON avatars(display_order, created_at)
  WHERE is_starter = true;
