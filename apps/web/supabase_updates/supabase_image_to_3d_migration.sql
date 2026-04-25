-- ============================================================
-- Image-to-3D Generation Feature: Database Migration
-- ============================================================
-- Run this in Supabase SQL Editor after existing schema is set up.
-- Creates: user_credits, image_to_3d_jobs, credit_purchases tables
-- Creates: deduct_credit atomic function
-- Alters: bits table with source + generation_job_id columns
-- ============================================================

-- 1. User credits table
CREATE TABLE IF NOT EXISTS user_credits (
  user_id TEXT PRIMARY KEY,
  remaining INTEGER DEFAULT 0 CHECK (remaining >= 0),
  total_purchased INTEGER DEFAULT 0,
  free_trial_used BOOLEAN DEFAULT FALSE,
  last_purchase_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own credits" ON user_credits;
CREATE POLICY "Users can read own credits"
  ON user_credits FOR SELECT
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

-- 2. Generation jobs table
CREATE TABLE IF NOT EXISTS image_to_3d_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  image_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  quality TEXT DEFAULT 'balanced'
    CHECK (quality IN ('fast', 'balanced', 'high')),
  model_name TEXT,
  output_model_path TEXT,
  thumbnail_path TEXT,
  model_stats JSONB,
  error_message TEXT,
  retry_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_image_to_3d_user_jobs
  ON image_to_3d_jobs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_image_to_3d_status
  ON image_to_3d_jobs (status, created_at);

ALTER TABLE image_to_3d_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own jobs" ON image_to_3d_jobs;
CREATE POLICY "Users can read own jobs"
  ON image_to_3d_jobs FOR SELECT
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

-- 3. Credit purchases table (Stripe integration)
CREATE TABLE IF NOT EXISTS credit_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  amount_usd DECIMAL(10,2) NOT NULL,
  credits_purchased INTEGER NOT NULL,
  stripe_payment_id TEXT,
  stripe_session_id TEXT UNIQUE,
  status TEXT DEFAULT 'completed'
    CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_purchases_user
  ON credit_purchases (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_purchases_stripe_session
  ON credit_purchases (stripe_session_id);

ALTER TABLE credit_purchases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own purchases" ON credit_purchases;
CREATE POLICY "Users can read own purchases"
  ON credit_purchases FOR SELECT
  USING (user_id = current_setting('request.jwt.claims', true)::json->>'sub');

-- 4. Atomic credit deduction function (prevents race conditions)
-- Accepts p_amount so different quality presets consume different credits.
-- Defaults to 1 so existing callers without p_amount still work.
CREATE OR REPLACE FUNCTION deduct_credit(p_user_id TEXT, p_amount INTEGER DEFAULT 1)
RETURNS JSONB AS $$
DECLARE
  v_remaining INTEGER;
BEGIN
  UPDATE user_credits
  SET remaining = remaining - p_amount
  WHERE user_id = p_user_id AND remaining >= p_amount
  RETURNING remaining INTO v_remaining;

  IF NOT FOUND THEN
    SELECT remaining INTO v_remaining FROM user_credits WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', false, 'remaining', COALESCE(v_remaining, 0));
  END IF;

  RETURN jsonb_build_object('success', true, 'remaining', v_remaining);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Function to grant free trial credits
CREATE OR REPLACE FUNCTION grant_free_trial(p_user_id TEXT)
RETURNS JSONB AS $$
DECLARE
  v_trial_used BOOLEAN;
  v_remaining INTEGER;
BEGIN
  -- Atomic upsert: try to insert with free trial, or lock existing row
  INSERT INTO user_credits (user_id, remaining, total_purchased, free_trial_used)
  VALUES (p_user_id, 5, 0, TRUE)
  ON CONFLICT (user_id) DO NOTHING;

  -- If insert succeeded, we're done
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'credits_granted', 5);
  END IF;

  -- Row exists — lock it FOR UPDATE to prevent race condition
  SELECT free_trial_used INTO v_trial_used
  FROM user_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_trial_used THEN
    RETURN jsonb_build_object('success', false, 'credits_granted', 0, 'reason', 'trial_already_used');
  END IF;

  -- Grant trial atomically
  UPDATE user_credits
  SET remaining = remaining + 5, free_trial_used = TRUE
  WHERE user_id = p_user_id AND free_trial_used = FALSE
  RETURNING remaining INTO v_remaining;

  IF NOT FOUND THEN
    -- Lost race — another transaction already granted
    RETURN jsonb_build_object('success', false, 'credits_granted', 0, 'reason', 'trial_already_used');
  END IF;

  RETURN jsonb_build_object('success', true, 'credits_granted', 5);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Function to add purchased credits
CREATE OR REPLACE FUNCTION add_purchased_credits(p_user_id TEXT, p_credits INTEGER)
RETURNS JSONB AS $$
DECLARE
  v_remaining INTEGER;
BEGIN
  INSERT INTO user_credits (user_id, remaining, total_purchased, last_purchase_at)
  VALUES (p_user_id, p_credits, p_credits, NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    remaining = user_credits.remaining + p_credits,
    total_purchased = user_credits.total_purchased + p_credits,
    last_purchase_at = NOW()
  RETURNING remaining INTO v_remaining;

  RETURN jsonb_build_object('success', true, 'remaining', v_remaining);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Refund credit on failed generation (requires valid failed job)
-- Accepts p_amount to refund the same amount that was deducted.
-- Defaults to 1 to match the fast preset cost.
CREATE OR REPLACE FUNCTION refund_credit(p_user_id TEXT, p_job_id UUID DEFAULT NULL, p_amount INTEGER DEFAULT 1)
RETURNS JSONB AS $$
DECLARE
  v_remaining INTEGER;
  v_job_status TEXT;
BEGIN
  -- If a job_id is provided, verify the job actually failed and belongs to the user
  IF p_job_id IS NOT NULL THEN
    SELECT status INTO v_job_status
    FROM image_to_3d_jobs
    WHERE id = p_job_id AND user_id = p_user_id;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'reason', 'job_not_found');
    END IF;

    IF v_job_status != 'failed' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'job_not_failed');
    END IF;

    -- Mark job as refunded to prevent double-refund
    UPDATE image_to_3d_jobs
    SET error_message = COALESCE(error_message, '') || ' [credit refunded]'
    WHERE id = p_job_id AND user_id = p_user_id
      AND error_message NOT LIKE '%[credit refunded]%';

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'reason', 'already_refunded');
    END IF;
  END IF;

  UPDATE user_credits
  SET remaining = remaining + p_amount
  WHERE user_id = p_user_id
  RETURNING remaining INTO v_remaining;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'user_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'remaining', v_remaining);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Add source tracking to existing bits table
ALTER TABLE bits ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'upload';
ALTER TABLE bits ADD COLUMN IF NOT EXISTS generation_job_id UUID REFERENCES image_to_3d_jobs(id);

-- 9. Storage bucket (run in Supabase dashboard or via management API)
-- INSERT INTO storage.buckets (id, name, public)
-- VALUES ('generated-models', 'generated-models', false);
--
-- Storage policy: users can read their own generated models
-- CREATE POLICY "Users can read own generated models"
--   ON storage.objects FOR SELECT
--   USING (bucket_id = 'generated-models' AND (storage.foldername(name))[2] = current_setting('request.jwt.claims', true)::json->>'sub');
