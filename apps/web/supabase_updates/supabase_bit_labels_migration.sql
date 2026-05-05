-- ============================================================
-- Bit Label System Migration
-- ============================================================
-- 1. Add labels JSONB column to bits
-- 2. Create bit_label_registry table
-- 3. Backfill labels.region from existing preferred_joint_types
-- ============================================================

-- 1. labels column
ALTER TABLE bits ADD COLUMN IF NOT EXISTS labels JSONB NOT NULL DEFAULT '{}';

-- Index for JSONB containment queries used by catalogSearch
CREATE INDEX IF NOT EXISTS idx_bits_labels ON bits USING GIN (labels);

-- 2. Registry table — one row per (category, value) pair
CREATE TABLE IF NOT EXISTS bit_label_registry (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category TEXT NOT NULL,
  value TEXT NOT NULL,
  is_predefined BOOLEAN NOT NULL DEFAULT FALSE,
  is_approved BOOLEAN NOT NULL DEFAULT TRUE,
  use_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category, value)
);

CREATE INDEX IF NOT EXISTS idx_bit_label_registry_category ON bit_label_registry(category);
CREATE INDEX IF NOT EXISTS idx_bit_label_registry_approved ON bit_label_registry(is_approved);

-- 3. Backfill: convert anatomy preferred_joint_types → labels.region
UPDATE bits
SET labels = jsonb_set(
  labels,
  '{region}',
  (
    SELECT COALESCE(jsonb_agg(DISTINCT region_label), '[]'::jsonb)
    FROM (
      SELECT
        CASE jt.v
          WHEN 'HeadTop'        THEN 'head'
          WHEN 'HeadFront'      THEN 'head'
          WHEN 'HeadBack'       THEN 'head'
          WHEN 'HeadLeft'       THEN 'head'
          WHEN 'HeadRight'      THEN 'head'
          WHEN 'TorsoTop'       THEN 'torso'
          WHEN 'TorsoFront'     THEN 'torso'
          WHEN 'TorsoBack'      THEN 'torso'
          WHEN 'TorsoLeft'      THEN 'torso'
          WHEN 'TorsoRight'     THEN 'torso'
          WHEN 'TorsoBottom'    THEN 'torso'
          WHEN 'LeftShoulder'   THEN 'arms'
          WHEN 'RightShoulder'  THEN 'arms'
          WHEN 'LeftElbow'      THEN 'arms'
          WHEN 'RightElbow'     THEN 'arms'
          WHEN 'LeftWrist'      THEN 'hands'
          WHEN 'RightWrist'     THEN 'hands'
          WHEN 'LeftThumb'      THEN 'fingers'
          WHEN 'LeftIndex'      THEN 'fingers'
          WHEN 'LeftMiddle'     THEN 'fingers'
          WHEN 'LeftRing'       THEN 'fingers'
          WHEN 'LeftPinky'      THEN 'fingers'
          WHEN 'RightThumb'     THEN 'fingers'
          WHEN 'RightIndex'     THEN 'fingers'
          WHEN 'RightMiddle'    THEN 'fingers'
          WHEN 'RightRing'      THEN 'fingers'
          WHEN 'RightPinky'     THEN 'fingers'
          WHEN 'LeftHip'        THEN 'legs'
          WHEN 'LeftKnee'       THEN 'legs'
          WHEN 'RightHip'       THEN 'legs'
          WHEN 'RightKnee'      THEN 'legs'
          WHEN 'LeftAnkle'      THEN 'feet'
          WHEN 'RightAnkle'     THEN 'feet'
          ELSE NULL
        END AS region_label
      FROM jsonb_array_elements_text(
        COALESCE(to_jsonb(bits.preferred_joint_types), '[]'::jsonb)
      ) AS jt(v)
    ) sub
    WHERE region_label IS NOT NULL
  ),
  true  -- create key if missing
)
WHERE preferred_joint_types IS NOT NULL
  AND array_length(preferred_joint_types, 1) > 0;
