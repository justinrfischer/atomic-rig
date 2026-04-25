-- Migration: Add is_starter column to bits table
-- Purpose: Flag bits as part of the public "starter set" available to all users
-- Run this in the Supabase SQL Editor

-- 1. Add is_starter column (defaults false so existing bits are unaffected)
ALTER TABLE bits ADD COLUMN IF NOT EXISTS is_starter BOOLEAN DEFAULT false NOT NULL;

-- 2. Index for fast queries like "fetch all starter bits"
CREATE INDEX IF NOT EXISTS idx_bits_is_starter ON bits(is_starter) WHERE is_starter = true;

-- 3. Add display_order for controlling bit order in the starter set
ALTER TABLE bits ADD COLUMN IF NOT EXISTS display_order INT DEFAULT 0 NOT NULL;
