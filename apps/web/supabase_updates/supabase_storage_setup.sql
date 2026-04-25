-- Supabase Storage Buckets Setup
-- Run these commands in Supabase Dashboard > Storage

-- ============================================================================
-- IMPORTANT: These commands must be run in the Supabase Dashboard UI
-- Go to: https://supabase.com/dashboard/project/lnxxybtbqvpiugcamoqp/storage/buckets
-- ============================================================================

-- Step 1: Create Buckets via UI
-- Click "New bucket" button three times and create:

-- 1. Bucket Name: public-bits
--    Public: YES
--    File size limit: 50MB
--    Allowed MIME types: model/gltf-binary, model/gltf+json

-- 2. Bucket Name: user-uploads  
--    Public: NO
--    File size limit: 50MB
--    Allowed MIME types: model/gltf-binary, model/gltf+json

-- 3. Bucket Name: thumbnails
--    Public: YES
--    File size limit: 5MB
--    Allowed MIME types: image/jpeg, image/png, image/webp

-- ============================================================================
-- Step 2: Configure Bucket Policies (run in SQL Editor)
-- ============================================================================

-- Policy: Anyone can view public-bits bucket files
CREATE POLICY "Public bits are viewable by everyone"
ON storage.objects FOR SELECT
USING (bucket_id = 'public-bits');

-- Policy: Authenticated users can upload to user-uploads
CREATE POLICY "Users can upload their own files"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'user-uploads' 
  AND auth.jwt() ->> 'sub' = (storage.foldername(name))[1]
);

-- Policy: Users can view their own uploads
CREATE POLICY "Users can view their own uploads"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'user-uploads'
  AND auth.jwt() ->> 'sub' = (storage.foldername(name))[1]
);

-- Policy: Users can delete their own uploads
CREATE POLICY "Users can delete their own uploads"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'user-uploads'
  AND auth.jwt() ->> 'sub' = (storage.foldername(name))[1]
);

-- Policy: Anyone can view thumbnails
CREATE POLICY "Thumbnails are viewable by everyone"
ON storage.objects FOR SELECT
USING (bucket_id = 'thumbnails');

-- Policy: Authenticated users can upload thumbnails
CREATE POLICY "Users can upload thumbnails"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'thumbnails'
  AND auth.jwt() ->> 'sub' = (storage.foldername(name))[1]
);

-- Policy: Users can update their thumbnails
CREATE POLICY "Users can update their thumbnails"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'thumbnails'
  AND auth.jwt() ->> 'sub' = (storage.foldername(name))[1]
);

-- ============================================================================
-- Step 3: Set up CORS (if needed for direct browser uploads)
-- ============================================================================
-- This is configured in Supabase Dashboard > Storage > Settings
-- Add your domains:
-- - http://localhost:3000
-- - https://robo-mill.vercel.app
-- - https://*.vercel.app (for preview deployments)

-- ============================================================================
-- Step 4: Storage Monitoring Function
-- ============================================================================

-- Function to calculate total storage usage
CREATE OR REPLACE FUNCTION get_storage_usage()
RETURNS TABLE (
  bucket_name TEXT,
  file_count BIGINT,
  total_size_bytes BIGINT,
  total_size_mb NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    bucket_id,
    COUNT(*) as file_count,
    COALESCE(SUM((metadata->>'size')::BIGINT), 0) as total_size_bytes,
    ROUND(COALESCE(SUM((metadata->>'size')::BIGINT), 0) / 1024.0 / 1024.0, 2) as total_size_mb
  FROM storage.objects
  GROUP BY bucket_id;
END;
$$ LANGUAGE plpgsql;

-- View for easy storage monitoring
CREATE OR REPLACE VIEW storage_usage_summary AS
SELECT 
  bucket_name,
  file_count,
  total_size_mb,
  ROUND((total_size_mb / 1024.0), 2) as total_size_gb,
  ROUND((total_size_mb / 1024.0 / 1.0) * 100, 1) as percent_of_free_tier
FROM get_storage_usage()
ORDER BY total_size_mb DESC;

-- Query to check current usage:
-- SELECT * FROM storage_usage_summary;
-- SELECT SUM(total_size_mb) as total_mb, 
--        ROUND(SUM(total_size_mb) / 1024.0, 2) as total_gb 
-- FROM get_storage_usage();

-- ============================================================================
-- ALERT SETUP (Manual Monitoring)
-- ============================================================================
-- Supabase free tier doesn't have built-in alerting for storage
-- 
-- RECOMMENDED APPROACH:
-- 1. Create a weekly cron job API route to check storage
-- 2. Send email/Slack notification when > 800MB (80% of 1GB)
-- 3. Implement in /api/cron/check-storage route
-- 
-- MIGRATION TRIGGER:
-- - At 800MB: Plan Cloudflare R2 migration
-- - At 950MB: Execute migration
-- 
-- CLOUDFLARE R2 BENEFITS:
-- - 10GB free storage (10x more)
-- - Zero egress fees (unlimited downloads)
-- - S3-compatible API
-- - Better for production scale
