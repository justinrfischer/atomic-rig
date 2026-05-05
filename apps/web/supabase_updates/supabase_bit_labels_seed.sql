-- Seed predefined labels into bit_label_registry
-- Run AFTER supabase_bit_labels_migration.sql
-- Safe to re-run (ON CONFLICT DO NOTHING)

INSERT INTO bit_label_registry (category, value, is_predefined, is_approved, use_count)
VALUES
  -- region
  ('region', 'head',      TRUE, TRUE, 0),
  ('region', 'torso',     TRUE, TRUE, 0),
  ('region', 'arms',      TRUE, TRUE, 0),
  ('region', 'hands',     TRUE, TRUE, 0),
  ('region', 'fingers',   TRUE, TRUE, 0),
  ('region', 'legs',      TRUE, TRUE, 0),
  ('region', 'feet',      TRUE, TRUE, 0),
  ('region', 'universal', TRUE, TRUE, 0),
  -- style
  ('style', 'sci-fi',     TRUE, TRUE, 0),
  ('style', 'cyberpunk',  TRUE, TRUE, 0),
  ('style', 'fantasy',    TRUE, TRUE, 0),
  ('style', 'military',   TRUE, TRUE, 0),
  ('style', 'industrial', TRUE, TRUE, 0),
  ('style', 'steampunk',  TRUE, TRUE, 0),
  ('style', 'organic',    TRUE, TRUE, 0),
  ('style', 'minimalist', TRUE, TRUE, 0),
  ('style', 'horror',     TRUE, TRUE, 0),
  ('style', 'sports',     TRUE, TRUE, 0),
  -- shape
  ('shape', 'cylindrical', TRUE, TRUE, 0),
  ('shape', 'flat-panel',  TRUE, TRUE, 0),
  ('shape', 'angular',     TRUE, TRUE, 0),
  ('shape', 'rounded',     TRUE, TRUE, 0),
  ('shape', 'elongated',   TRUE, TRUE, 0),
  ('shape', 'compact',     TRUE, TRUE, 0),
  ('shape', 'spiky',       TRUE, TRUE, 0),
  ('shape', 'asymmetric',  TRUE, TRUE, 0),
  -- material_look
  ('material_look', 'metallic',    TRUE, TRUE, 0),
  ('material_look', 'armored',     TRUE, TRUE, 0),
  ('material_look', 'glowing',     TRUE, TRUE, 0),
  ('material_look', 'weathered',   TRUE, TRUE, 0),
  ('material_look', 'stone',       TRUE, TRUE, 0),
  ('material_look', 'fabric',      TRUE, TRUE, 0),
  ('material_look', 'transparent', TRUE, TRUE, 0),
  ('material_look', 'clean',       TRUE, TRUE, 0),
  -- type
  ('type', 'armor',       TRUE, TRUE, 0),
  ('type', 'structure',   TRUE, TRUE, 0),
  ('type', 'joint-cover', TRUE, TRUE, 0),
  ('type', 'decoration',  TRUE, TRUE, 0),
  ('type', 'weapon',      TRUE, TRUE, 0),
  ('type', 'wing-fin',    TRUE, TRUE, 0),
  ('type', 'tube-cable',  TRUE, TRUE, 0)
ON CONFLICT (category, value) DO NOTHING;
