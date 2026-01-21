# Storage Migration Plan: Supabase → Cloudflare R2

## Current Status: Supabase Storage
- **Capacity**: 1GB free tier
- **Alert Threshold**: 800MB (80%)
- **Bandwidth**: 2GB/month
- **Cost at scale**: $0.021/GB storage + egress fees

## Migration Trigger
**Execute migration when:**
- Storage reaches 800MB (80% of free tier)
- OR Monthly bandwidth exceeds 1.5GB (75% of limit)
- OR Approaching 100+ users with uploaded content

## Why Cloudflare R2?

| Feature | Supabase Storage | Cloudflare R2 |
|---------|-----------------|---------------|
| Free Storage | 1GB | 10GB (10x more) |
| Free Bandwidth | 2GB/month | **Unlimited** (zero egress) |
| Requests/month | Unlimited | 1 million |
| Cost after free | $0.021/GB + egress | $0.015/GB, no egress |
| Best for | Early development | Production scale |

**Key Benefit**: R2's **zero egress fees** save massive costs as .glb files are downloaded frequently by users.

## Migration Steps

### 1. Set up Cloudflare R2
```bash
# Create account at cloudflare.com
# Enable R2 in dashboard
# Create buckets: robomill-bits, robomill-uploads
# Generate API keys
```

### 2. Update Environment Variables
```bash
R2_ACCOUNT_ID=your_account_id
R2_ACCESS_KEY_ID=your_access_key
R2_SECRET_ACCESS_KEY=your_secret_key
R2_BUCKET_NAME=robomill-bits
```

### 3. Install S3 SDK
```bash
npm install @aws-sdk/client-s3
```

### 4. Create R2 Client
```typescript
// lib/r2-storage.ts
import { S3Client } from '@aws-sdk/client-s3'

export const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!
  }
})
```

### 5. Migrate Data
```bash
# Use migration script to copy files from Supabase to R2
# Update database URLs to point to R2
# Test all file access
# Switch storage backend in environment
```

### 6. Update Code
- Change upload functions to use R2
- Update public URLs to R2 CDN
- Keep Supabase as fallback temporarily
- Monitor for 1 week before deprecating Supabase storage

## Monitoring During Migration
- [ ] Track failed uploads
- [ ] Monitor download speeds (R2 should be faster)
- [ ] Check storage costs weekly
- [ ] Verify all URLs redirect correctly
- [ ] Test from multiple geographic locations

## Rollback Plan
Keep Supabase storage active for 30 days after migration as backup. If issues arise:
1. Switch environment variable back to Supabase
2. Re-sync any new files from R2 → Supabase
3. Debug R2 issues while on Supabase
4. Re-attempt migration when fixed

## Cost Comparison (at 100 active users)

### Supabase
- Storage: 5GB × $0.021 = $0.105/GB = ~$0.52/month
- Bandwidth: 50GB × $0.09 = $4.50/month
- **Total: ~$5/month**

### Cloudflare R2
- Storage: 5GB (within 10GB free) = $0
- Bandwidth: Unlimited = $0
- Requests: ~100K/month (within 1M free) = $0
- **Total: $0/month** 

## When to Migrate
- **Now**: Set up monitoring
- **At 800MB**: Prepare R2 account and test
- **At 950MB**: Execute migration
- **Alternative**: Migrate at 50+ users even if under storage limit

## Implementation Priority
1. ✅ Set up storage monitoring endpoint (DONE)
2. Create weekly cron to check storage
3. Email alert when >800MB
4. Document R2 setup process
5. Create migration script
6. Test R2 in staging
7. Execute migration when triggered
