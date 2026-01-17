# RoboMill Infrastructure & Cost Plan

**Last Updated:** January 16, 2026  
**Status:** Phase 1 - Development & Early Launch

## Executive Summary

**Phase 1-3 (Months 0-6): $0/month** - All services on free tier  
**Phase 4+ (Month 6+): $30-50/month** - Scaling to paid tiers  
**Break-even target:** ~500 premium users at $5/month = $2,500 MRR

---

## Recommended Tech Stack

### ✅ Selected Services (Free Tier First)

| Service | Provider | Why Selected |
|---------|----------|--------------|
| **Hosting** | Vercel | Best Next.js integration, instant GitHub deploys, generous free tier |
| **Auth** | Clerk | Excellent DX, pre-built UI components, 10K MAU free |
| **Database** | Supabase PostgreSQL | 500MB free, realtime subscriptions, easy setup |
| **File Storage** | Supabase Storage (Phase 1) → Cloudflare R2 (Scale) | 1GB free initially, R2 has no egress fees for scaling |
| **CDN** | Cloudflare | Unlimited free CDN + DDoS protection + SSL |
| **Monitoring** | Sentry | 5K errors/month free, essential for debugging |
| **Payments** | Stripe | Industry standard, 2.9% + $0.30/transaction |

---

## Free Tier Limits & Monitoring

### 🟢 Vercel (Hosting)
- **Free Tier:** Unlimited bandwidth, 100GB/month data transfer, hobby projects
- **Limits:** 
  - No team collaboration
  - Community support only
  - Vercel branding on deploy URLs
- **Upgrade Trigger:** 
  - Need commercial license ($20/month Pro)
  - Team collaboration required
  - Advanced analytics needed
- **Monitoring:** 
  - Check bandwidth usage in Vercel dashboard
  - Set up analytics once available on paid plan

### 🟢 Clerk (Authentication)
- **Free Tier:** 10,000 Monthly Active Users (MAU)
- **Limits:**
  - 1 application
  - Email/password, OAuth (Google, GitHub, etc.)
  - No SSO or advanced security features
- **Upgrade Trigger:**
  - > 10K MAU ($25/month Pro = 50K MAU)
  - Need SSO for enterprise customers
  - Advanced user management features
- **Monitoring:**
  - MAU count visible in Clerk dashboard
  - Set alert at 8K MAU (80% threshold)

**Alternative:** Supabase Auth (unlimited users free, but less UI out-of-the-box)

### 🟢 Supabase (Database + Storage)
- **Free Tier:**
  - 500MB database storage
  - 1GB file storage
  - 2GB bandwidth/month
  - Unlimited API requests
  - Up to 500MB database backups
- **Limits:**
  - Projects paused after 1 week inactivity (can unpause)
  - Shared CPU resources
  - Community support only
- **Upgrade Trigger:**
  - > 500MB database ($25/month Pro = 8GB)
  - > 1GB file storage
  - > 2GB bandwidth/month
  - Need dedicated resources or daily backups
- **Monitoring:**
  - Database size: `SELECT pg_size_pretty(pg_database_size('postgres'));`
  - Storage: Check dashboard for file storage usage
  - Set up alerts in Supabase dashboard at 80% of limits

### 🟢 Cloudflare R2 (File Storage - Scaling Option)
- **Free Tier:**
  - 10GB storage/month
  - 1M Class A operations (writes)
  - 10M Class B operations (reads)
- **Paid Pricing:**
  - $0.015/GB/month storage
  - No egress fees (huge savings vs S3)
- **Upgrade Trigger:**
  - > 10GB asset storage
  - Heavy read/write operations
- **Use Case:** Switch from Supabase Storage when you have 50+ premium bits (each ~5-10MB with textures = 250MB-500MB)

### 🟢 Cloudflare (CDN)
- **Free Tier:** Unlimited bandwidth, DDoS protection, SSL
- **No cost concerns for Phase 1-3**
- **Upgrade Trigger ($20/month Pro):**
  - Image optimization needed
  - Advanced caching rules
  - Cloudflare Workers for edge compute

### 🟢 Sentry (Error Monitoring)
- **Free Tier:** 5,000 errors/month, 1 user, 1 project
- **Limits:**
  - 30-day error retention
  - No teams/collaboration
- **Upgrade Trigger:**
  - > 5K errors/month ($26/month Team)
  - Need longer retention
  - Team collaboration
- **Monitoring:**
  - Set up error rate alerts in Sentry
  - If hitting 5K/month, investigate high-frequency errors first (likely a bug)

### 🟡 Stripe (Payments)
- **Pricing:** 2.9% + $0.30 per transaction
- **No monthly fee**
- **Cost Example:**
  - $5 premium bit purchase = $0.445 fee (8.9%)
  - $10 subscription = $0.59 fee (5.9%)
- **Volume Discounts:** Contact Stripe at high volume (>$80K/month)

---

## Cost Projections

### Phase 1-3: Development & Early Launch (Months 0-6)
**Target:** Launch with 70-80 bits, 5K registered users, 30% MAU (1,500 MAU)

| Service | Status | Monthly Cost |
|---------|--------|--------------|
| Vercel | Free tier | $0 |
| Clerk | Free tier (< 10K MAU) | $0 |
| Supabase | Free tier (< 500MB DB + 1GB storage) | $0 |
| Cloudflare | Free tier | $0 |
| Sentry | Free tier (< 5K errors) | $0 |
| **Total** | | **$0/month** |

**Assumptions:**
- ~200 bits in catalog (100 free, 100 premium) = ~500MB-1GB assets
- User avatars (JSON only, no large files) = ~50MB database
- Early adopters, light usage

### Phase 4+: Growth (Month 6+)
**Target:** 10K registered users, 3K MAU, active marketplace

| Service | Tier | Monthly Cost |
|---------|------|--------------|
| Vercel | Pro (commercial use) | $20 |
| Clerk | Pro (< 50K MAU) | $25 |
| Supabase | Pro (8GB DB + 100GB storage) | $25 |
| Cloudflare R2 | ~20GB storage | $0.30 |
| Cloudflare CDN | Free | $0 |
| Sentry | Team (50K errors) | $26 |
| **Total** | | **~$96/month** |

**Revenue at this point:**
- 500 premium users at $5/month = $2,500 MRR
- Marketplace sales (~$500/month at 15% commission) = $75/month
- **Gross Revenue:** $2,575/month
- **Infrastructure Cost:** $96/month (3.7% of revenue)
- **Net (before other costs):** $2,479/month

### Phase 5: Scale (Year 2+)
**Target:** 50K users, 15K MAU, $10K+ MRR

| Service | Tier | Monthly Cost |
|---------|------|--------------|
| Vercel | Pro | $20 |
| Clerk | Production (100K MAU) | $99 |
| Supabase | Pro | $25-50 (may need Team at $599 for dedicated resources) |
| Cloudflare R2 | ~100GB | $1.50 |
| Cloudflare CDN | Free or Pro | $0-20 |
| Sentry | Business | $80 |
| **Total** | | **~$225-250/month** |

**Revenue:** $10K+ MRR = 2.5% infrastructure cost

---

## Upgrade Decision Tree

```
Start: All services on free tier ($0/month)

Month 1-3 (Development):
└─ Monitor: Database size, storage, MAU
   └─ Action: None expected

Month 4-6 (Launch):
├─ IF MAU > 8K → Upgrade Clerk to Pro ($25/month)
├─ IF Database > 400MB → Upgrade Supabase to Pro ($25/month)
├─ IF Launching commercially → Upgrade Vercel to Pro ($20/month)
└─ Action: Likely first paid upgrade: Vercel Pro for commercial use

Month 7-12 (Growth):
├─ IF MAU > 10K → Already on Clerk Pro (good to 50K)
├─ IF Assets > 10GB → Migrate to Cloudflare R2 (<$1/month)
├─ IF Errors > 5K/month → Upgrade Sentry to Team ($26/month)
└─ Action: Likely total cost $50-75/month

Year 2+ (Scale):
├─ IF MAU > 50K → Upgrade Clerk to Production ($99/month)
├─ IF DB needs dedicated resources → Upgrade Supabase to Team ($599/month)
└─ Action: Re-evaluate cost vs. hosting elsewhere (AWS, GCP)
```

---

## Monitoring Setup (Action Items)

### Immediate (Week 1)
- [ ] Create Sentry account and add to Next.js app
- [ ] Enable Vercel analytics (free)
- [ ] Set up Supabase project and note database size

### Before Launch (Week 8-10)
- [ ] **Vercel:** Review bandwidth usage, prepare for Pro upgrade if commercial
- [ ] **Clerk:** Set up MAU monitoring, create alert at 8K users
- [ ] **Supabase:** 
  - Enable Database webhook for size monitoring
  - Set up Storage alerts at 800MB (80% of 1GB)
  - Create backup plan (export to R2 or S3)
- [ ] **Sentry:** Set error rate alerts (> 1000 errors/day = investigate)

### Monthly (Post-Launch)
- [ ] Review Vercel bandwidth (log in dashboard)
- [ ] Check Clerk MAU (dashboard)
- [ ] Query Supabase DB size:
  ```sql
  SELECT 
    pg_size_pretty(pg_database_size('postgres')) as db_size,
    pg_size_pretty(pg_total_relation_size('public.*')) as tables_size;
  ```
- [ ] Check Supabase Storage (dashboard)
- [ ] Review Sentry error budget (5K/month)
- [ ] Stripe transaction volume and fees

### Quarterly
- [ ] Evaluate cost vs. user growth
- [ ] Consider alternative providers if costs spike
- [ ] Review and optimize database queries (slow queries = more DB load)
- [ ] Clean up unused assets (old bit versions, test files)

---

## Cost Optimization Strategies

### Database
1. **Compress avatar JSON** - Use gzip or brotli for storage (can reduce by 70%)
2. **Offload large data** - Store bit metadata in DB, actual .glb files in R2/Storage
3. **Archive old data** - Move inactive users to cold storage after 6 months
4. **Indexes** - Proper indexing reduces query cost and DB load

### Storage
1. **Asset deduplication** - Same texture used across multiple bits? Store once
2. **Lazy loading** - Don't load all bits on page load, load on-demand
3. **Compression** - Use Draco compression for .glb files (50-90% size reduction)
4. **CDN caching** - Cloudflare caches assets at edge, reduces origin requests

### Bandwidth
1. **Cloudflare caching** - Set long cache TTLs for static assets (bits, textures)
2. **Image optimization** - Use next/image for thumbnails, consider WebP
3. **Code splitting** - Next.js does this automatically, but verify bundle size

### Compute
1. **Serverless functions** - Vercel functions are free tier, but cold starts exist
2. **Client-side rendering** - All 3D rendering happens client-side (Three.js)
3. **API rate limiting** - Prevent abuse, reduces DB/compute load

---

## Alternative Providers (Considered but Not Selected)

| Service | Provider | Why Not |
|---------|----------|---------|
| Hosting | Netlify | Similar to Vercel, but Vercel better for Next.js |
| Hosting | AWS Amplify | More complex setup, not as good DX |
| Auth | Auth0 | More expensive ($35/month for 1K MAU), overkill for Phase 1 |
| Auth | Firebase Auth | Ties you into Firebase ecosystem, harder to migrate |
| Database | PlanetScale | Great for scaling MySQL, but we prefer PostgreSQL + Supabase ecosystem |
| Database | Neon | PostgreSQL focused, but Supabase has more features (storage, realtime) |
| Storage | AWS S3 | Egress fees add up fast, R2 better for public assets |
| Monitoring | LogRocket | Session replay is nice, but expensive ($99/month) |

---

## Risk Mitigation

### Vendor Lock-in
- **Database:** Use standard PostgreSQL (easy to migrate to any provider)
- **Auth:** Clerk has export tools, but switching auth providers is painful (plan to stay)
- **Storage:** Use standard S3-compatible APIs (R2, S3, MinIO all compatible)
- **Hosting:** Next.js can deploy anywhere (Vercel, Netlify, self-hosted)

### Cost Overruns
- **Set billing alerts** - Stripe, Vercel, Supabase all support alerts
- **Monitor weekly** - Don't wait for monthly bill surprises
- **Have a backup plan** - Know how to migrate to cheaper alternatives if needed

### Service Downtime
- **Vercel:** 99.99% uptime SLA on Pro
- **Cloudflare:** Extremely reliable, powers 20% of the internet
- **Supabase:** Built on proven tech (PostgreSQL, AWS), but free tier has no SLA
- **Mitigation:** 
  - Enable Vercel's edge caching for static assets
  - Consider multi-region for Supabase at scale (Team plan)

---

## Summary & Recommendations

### ✅ For Phase 1 (Now - Month 6)
1. Start with **all free tiers** ($0/month)
2. Set up **monitoring and alerts** immediately
3. Don't optimize prematurely - free tiers are generous
4. Focus on product, not infrastructure

### ✅ First Paid Upgrade (Month 4-6)
1. **Vercel Pro** ($20/month) - Required for commercial use
2. Likely only paid service for first 6 months

### ✅ Growth Phase (Month 6-12)
1. Expect **$50-100/month** with 1K+ active users
2. Still under 5% of revenue if monetization is working
3. Focus on optimizing database and asset storage

### 🎯 Key Metrics to Watch
- **MAU** (Clerk: 10K free tier limit)
- **Database size** (Supabase: 500MB free tier limit)
- **Storage** (Supabase: 1GB, then switch to R2)
- **Errors** (Sentry: 5K/month limit)

### 📊 Break-even Analysis
- At **500 premium users** ($5/month) = $2,500 MRR
- Infrastructure cost: ~$100/month (4% of revenue)
- Break-even after other costs (domain, tools, etc.): ~600-700 users

---

## Questions or Concerns?

**Q: What if we hit limits earlier than expected?**  
A: All services have instant upgrades. Budget an extra $50-100/month buffer for unexpected growth.

**Q: Can we self-host to save money?**  
A: Not recommended for Phase 1-2. Your time is more valuable than $50/month. Consider at $500+/month infrastructure costs.

**Q: What about email for user notifications?**  
A: Consider Resend (3K emails/month free) or SendGrid (100 emails/day free) when needed. Not critical for Phase 1.

**Q: Should we use Firebase instead?**  
A: Firebase is great for prototypes, but vendor lock-in is real. Our stack (PostgreSQL, S3-compatible storage) is more portable.

---

**Next Steps:**
1. Create accounts for Vercel, Clerk, Supabase (Week 1)
2. Set up projects and link to GitHub repo (Week 1)
3. Add Sentry to Next.js app (Week 2)
4. Document API keys in `.env.local` (Week 2)
5. Set up monitoring dashboards (Week 3)
