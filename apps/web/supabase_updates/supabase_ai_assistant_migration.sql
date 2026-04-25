-- ============================================================
-- AI Assistant Migration
-- ============================================================
-- Adds full-text search support to the bits table so the
-- assistant can retrieve the most relevant bits for a given
-- prompt without an external embedding service.
--
-- search_vector combines: name (weight A), category (weight B),
-- description (weight C), tags joined as a string (weight C).
-- GIN index makes to_tsquery() fast at any catalog size.
-- ============================================================

-- 1. Add the tsvector column
ALTER TABLE bits ADD COLUMN IF NOT EXISTS search_vector tsvector;

-- 2. Populate it for all existing rows
UPDATE bits
SET search_vector =
  setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(category, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'C') ||
  setweight(to_tsvector('english', coalesce(array_to_string(tags, ' '), '')), 'C');

-- 3. Trigger to keep search_vector current on insert/update
CREATE OR REPLACE FUNCTION bits_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', coalesce(NEW.name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.category, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.description, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(array_to_string(NEW.tags, ' '), '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bits_search_vector_update ON bits;
CREATE TRIGGER bits_search_vector_update
  BEFORE INSERT OR UPDATE OF name, category, description, tags
  ON bits
  FOR EACH ROW EXECUTE FUNCTION bits_search_vector_trigger();

-- 4. GIN index for fast full-text queries
CREATE INDEX IF NOT EXISTS idx_bits_search_vector
  ON bits USING GIN(search_vector);

-- 5. Helper function for full-text search called by catalogSearch.ts
CREATE OR REPLACE FUNCTION search_bits_fts(query_text TEXT, max_results INT DEFAULT 15)
RETURNS TABLE(id TEXT, name TEXT, category TEXT, description TEXT, tags TEXT[], rank FLOAT4)
LANGUAGE sql STABLE AS $$
  SELECT
    id::TEXT, name, category, description, tags,
    ts_rank(search_vector, to_tsquery('english', query_text)) AS rank
  FROM bits
  WHERE
    is_approved = true
    AND search_vector @@ to_tsquery('english', query_text)
  ORDER BY rank DESC
  LIMIT max_results;
$$;
