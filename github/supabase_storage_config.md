# Supabase Storage Bucket Configuration

## Fix: "mime type application/octet-stream is not supported"

The storage buckets need to be configured to allow GLB model files.

### Steps to Configure:

1. **Open Supabase Dashboard**: https://supabase.com/dashboard
2. **Navigate to**: Storage → Buckets
3. **Select `user-uploads` bucket**
4. **Click "Edit"** or **Settings** icon
5. **Under "Allowed MIME types"**:
   - If the field is empty → Leave it empty (allows all types)
   - If there are specific types listed → Add these:
     ```
     model/gltf-binary
     application/octet-stream
     ```
6. **Save changes**

7. **Repeat for `thumbnails` bucket**:
   - Allowed MIME types:
     ```
     image/jpeg
     image/jpg
     image/png
     ```

### Alternative: Public Bucket Settings

If you want to make the buckets public (so models load without authentication):

1. Go to Storage → Buckets
2. Select bucket → Settings
3. Enable "Public bucket"
4. Save

**Note**: For user-uploaded content, keeping buckets private with RLS policies is more secure.

### Verify Configuration:

After configuring, try uploading a .glb file again. The error should be resolved.
