-- ============================================================
-- AI Assistant v2 Migration
-- ============================================================
-- Updates search_bits_fts() to also return preferred_joint_types,
-- so the assistant can see which bones each bit prefers.
--
-- Postgres requires DROP + CREATE to change a function's return
-- shape, so we drop first. Safe to run alongside the original
-- migration.
-- ============================================================

DROP FUNCTION IF EXISTS search_bits_fts(TEXT, INT);

CREATE OR REPLACE FUNCTION search_bits_fts(query_text TEXT, max_results INT DEFAULT 15)
RETURNS TABLE(
  id TEXT,
  name TEXT,
  category TEXT,
  description TEXT,
  tags TEXT[],
  preferred_joint_types TEXT[],
  rank FLOAT4
)
LANGUAGE sql STABLE AS $$
  SELECT
    id::TEXT,
    name,
    category,
    description,
    tags,
    preferred_joint_types,
    ts_rank(search_vector, to_tsquery('english', query_text)) AS rank
  FROM bits
  WHERE
    is_approved = true
    AND search_vector @@ to_tsquery('english', query_text)
  ORDER BY rank DESC
  LIMIT max_results;
$$;
