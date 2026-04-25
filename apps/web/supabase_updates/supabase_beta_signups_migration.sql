-- Migration: Create beta_signups table for Atomic Rig beta access requests
-- Run this in the Supabase SQL Editor

CREATE TABLE IF NOT EXISTS beta_signups (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL,
  name        TEXT NOT NULL,
  interest    TEXT,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | denied
  ip_address  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unique constraint to prevent duplicate signups per email
ALTER TABLE beta_signups
  ADD CONSTRAINT beta_signups_email_unique UNIQUE (email);

-- Index for fast admin queries (e.g. ORDER BY created_at)
CREATE INDEX IF NOT EXISTS idx_beta_signups_created_at
  ON beta_signups (created_at DESC);

-- RLS: table is insert-only from the public (service role used in API route)
ALTER TABLE beta_signups ENABLE ROW LEVEL SECURITY;

-- No SELECT policy — rows are only readable via the service role key
-- (used in the API route and Admin panel)
CREATE POLICY "service role only"
  ON beta_signups
  FOR ALL
  USING (false)
  WITH CHECK (false);
