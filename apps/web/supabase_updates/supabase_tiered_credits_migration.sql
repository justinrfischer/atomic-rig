-- ============================================================
-- Tiered Credits Migration
-- ============================================================
-- Updates deduct_credit and refund_credit to accept a p_amount
-- parameter so different quality presets consume different credits:
--   fast     → 1 credit
--   balanced → 2 credits
--   high     → 3 credits
--
-- Both functions default to p_amount=1 so existing callers
-- that omit the parameter continue to work unchanged.
-- ============================================================

-- Drop the old single-param overloads if they exist (created by the
-- initial base migration before tiered credits were introduced).
-- Safe to run multiple times — IF EXISTS prevents errors.
DROP FUNCTION IF EXISTS deduct_credit(TEXT);
DROP FUNCTION IF EXISTS refund_credit(TEXT, UUID);

-- Updated atomic credit deduction: deducts p_amount in one operation
-- and guards that remaining >= p_amount (prevents negative balances).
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
    -- Either user not found, or insufficient credits
    SELECT remaining INTO v_remaining FROM user_credits WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', false, 'remaining', COALESCE(v_remaining, 0));
  END IF;

  RETURN jsonb_build_object('success', true, 'remaining', v_remaining);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- Updated refund: refunds p_amount credits (matches what was deducted).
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
