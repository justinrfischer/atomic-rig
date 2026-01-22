# Phase 1 C: Infrastructure Setup - Detailed Checklist

This checklist breaks down all infrastructure services needed for RoboMill and the specific tasks required to set up each one.

**Total Time Estimate:** 12-15 hours  
**Phase 1-3 Cost:** $0/month (all free tiers)  
**Projected Scale Cost:** $30-50/month

---

## 1. Vercel (Hosting & Deployment) ✅

**Purpose:** Host Next.js application with automatic GitHub deployments
**Production URL:** https://robo-mill.vercel.app/

- [x] Create Vercel account at vercel.com
- [x] Link GitHub repository (justinrfischer/RoboMill)
- [x] Configure automatic deployments from master branch
- [x] Enable preview deployments for pull requests
- [x] Verify build settings (Next.js auto-detection)
- [x] Add environment variables in Vercel dashboard
- [x] Test deployment and verify production URL
- [x] Bookmark Vercel dashboard for monitoring
- [ ] (Later) Set up custom domain if desired

**Monitoring:** Build times, deployment frequency  
**Free Tier:** Unlimited bandwidth, 100GB/month  
**Upgrade:** Pro at $20/month (Month 4+)

---

## 2. Authentication Service (Choose One)

**Purpose:** User authentication, registration, sessions

### Option A: Clerk.dev (Recommended for ease) ✅ COMPLETED
- [x] Create Clerk account at clerk.dev
- [x] Create new application for RoboMill
- [x] Configure OAuth providers (Google, GitHub)
- [x] Choose authentication methods (email/password, magic links)
- [x] Install Clerk SDK: `npm install @clerk/nextjs`
- [x] Add authentication middleware to app (proxy.ts)
- [x] Configure login/signup UI components (modal mode in Navbar)
- [x] Set up session management
- [x] Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` to .env.local
- [x] Add `CLERK_SECRET_KEY` to .env.local
- [x] Add keys to Vercel environment variables
- [x] Test signup flow
- [x] Test login flow
- [x] Test logout flow
- [ ] Configure user roles/permissions (basic)

**Free Tier:** Up to 10K monthly active users  
**Cost:** $0/month Phase 1-3

### Option B: Supabase Auth
- [ ] Use existing Supabase project (see section 3)
- [ ] Configure auth settings in Supabase dashboard
- [ ] Enable email/password authentication
- [ ] Configure OAuth providers if desired
- [ ] Install auth helpers: `npm install @supabase/auth-helpers-nextjs`
- [ ] Set up authentication middleware
- [ ] Create login/signup pages
- [ ] Test authentication flows
supabase pwd= 1BqO7TegfiIYCOLi #find a better spot for this
**Free Tier:** Unlimited users  
**Cost:** $0/month

**Decision:** ✅ Clerk.dev selected and implemented

---

## 3. Supabase (Database & Backend)

**Purpose:** PostgreSQL database for avatars, users, bit metadata
**Project URL:** https://lnxxybtbqvpiugcamoqp.supabase.co

- [x] Create Supabase account at supabase.com
- [x] Create new project "RoboMill"
- [x] Choose database region (closest to target users)
- [x] Wait for project provisioning (2-3 minutes)
- [x] Copy project URL and anon key
- [x] Add `NEXT_PUBLIC_SUPABASE_URL` to .env.local
- [x] Add `NEXT_PUBLIC_SUPABASE_ANON_KEY` to .env.local
- [x] Add `SUPABASE_SERVICE_ROLE_KEY` to .env.local (get from Supabase dashboard > Settings > API)
- [x] Add variables to Vercel
- [x] Install Supabase client: `npm install @supabase/supabase-js`
- [x] Create database schema:
  - [x] Users table (using Clerk, not needed in Supabase)
  - [x] Avatars table (id, user_id, name, data, created_at, updated_at)
  - [x] Bit_library table (bit metadata, categories, tags)
  - [x] Collections table (saved avatar collections)
- [x] Configure Row Level Security (RLS) policies
- [x] Set up database indexes for common queries
- [x] Create API helper functions in /lib/supabase.ts
- [x] Test database connection
- [x] Test CRUD operations (create, read, update, delete)
- [x] Configure automatic backups (included in Supabase)
- [ ] Enable realtime subscriptions (if needed later)

**Monitoring:** Database size, query performance, API requests  
**Free Tier:** 500MB database, unlimited API requests  
**Upgrade Trigger:** Approaching 400MB database size  
**Upgrade Cost:** $25/month Pro

---

## 4. File Storage (Choose One)

**Purpose:** Store .glb files, textures, thumbnails, user uploads

### Option A: Supabase Storage (Simpler, same service) ✅ IN PROGRESS
- [x] Use existing Supabase project
- [x] Create storage bucket: `public-bits` (public read)
- [x] Create storage bucket: `user-uploads` (private)
- [x] Create storage bucket: `thumbnails` (public read)
- [x] Configure bucket policies and access rules
- [ ] Set up CORS settings (optional - only needed for direct browser uploads):
  - [ ] Go to Supabase Dashboard > Storage > Settings/Configuration
  - [ ] Add allowed origins: localhost:3000, robo-mill.vercel.app, *.vercel.app
  - [ ] Note: Can skip initially since uploads go through /api/upload route
- [x] Create file upload API route in Next.js (/api/upload)
- [ ] Implement file upload UI components
- [x] Add file validation (size limits, file types)
- [ ] Test file upload flow (with UI component)
- [ ] Test file download/serving
- [x] Verify CDN delivery (automatic)
- [x] Set up storage monitoring endpoint (/api/storage-usage)
- [x] Test storage monitoring - All buckets accessible, 0% used
- [x] Document migration plan to Cloudflare R2 (at 800MB threshold)

**Free Tier:** 1GB storage, 2GB bandwidth/month  
**Upgrade Trigger:** Approaching 800MB storage
**Alert**: Monitoring endpoint checks at 800MB (80% threshold)

### Option B: Cloudflare R2 (Better scaling, no egress fees)
- [ ] Create Cloudflare account at cloudflare.com
- [ ] Navigate to R2 in dashboard
- [ ] Enable R2 service
- [ ] Create bucket: `robomill-bits` (public)
- [ ] Create bucket: `robomill-uploads` (private)
- [ ] Generate R2 access keys
- [ ] Add `R2_ACCOUNT_ID` to .env.local
- [ ] Add `R2_ACCESS_KEY_ID` to .env.local
- [ ] Add `R2_SECRET_ACCESS_KEY` to .env.local
- [ ] Add variables to Vercel
- [ ] Install AWS S3 SDK: `npm install @aws-sdk/client-s3`
- [ ] Configure S3 client for R2 endpoint
- [ ] Set up bucket CORS policies
- [ ] Create upload/download helper functions
- [ ] Configure custom domain for public bucket (optional)
- [ ] Test file operations

**Free Tier:** 10GB storage, 1M requests/month, NO egress fees  
**Upgrade Cost:** $0.015/GB storage

**Decision:** ✅ Starting with Supabase Storage (simpler integration)
**Migration Plan:** Auto-migrate to Cloudflare R2 at 800MB (see docs/storage-migration-plan.md)

---

## 5. Cloudflare CDN

**Purpose:** Cache and deliver static assets globally

- [ ] Use existing Cloudflare account (from section 4) OR create new
- [ ] Add domain to Cloudflare (if using custom domain)
- [ ] Configure DNS settings
- [ ] Set up page rules for caching:
  - [ ] Cache .glb files (1 month TTL)
  - [ ] Cache .jpg, .png images (1 month TTL)
  - [ ] Cache .json files (1 week TTL)
  - [ ] Bypass cache for /api/* routes
- [ ] Enable HTTP/3
- [ ] Enable Brotli compression
- [ ] Configure SSL/TLS settings
- [ ] Enable DDoS protection (automatic)
- [ ] Test asset delivery
- [ ] Verify cache headers in browser dev tools
- [ ] Monitor cache hit rates in dashboard

**Free Tier:** Generous free tier included  
**Cost:** $0/month

---

## 6. Sentry (Error Monitoring)
#pwd YmEC9H#r4cf!.mL
**Purpose:** Track errors, performance issues, application health

- [x] Create Sentry account at sentry.io
- [x] Create new project for RoboMill
- [x] Select platform: Next.js
- [x] Copy DSN (Data Source Name)
- [x] Install Sentry: `npm install @sentry/nextjs` (wizard doesn't work in PowerShell)
- [x] Verify created files:
  - [x] sentry.client.config.ts
  - [x] sentry.server.config.ts
  - [x] sentry.edge.config.ts
  - [x] instrumentation.ts (Next.js 16 auto-enables this)
- [x] Add `SENTRY_DSN` to .env.local
- [x] Add `NEXT_PUBLIC_SENTRY_DSN` to .env.local
- [ ] Add variables to Vercel (next step)
- [x] Configure environment tags (development, production)
- [x] Set error sampling rate (100% for now)
- [x] Configure source maps for stack traces
- [ ] Add custom error boundaries in React (future)
- [x] Enable performance monitoring (tracesSampleRate: 1.0)
- [x] Test error reporting (throw test error) - WORKING ✅
- [ ] Set up alert rules:
  - [ ] Alert on new issues
  - [ ] Alert on error rate spikes (>10 errors/minute)
  - [ ] Alert on performance degradation
- [ ] Configure notification channels (email/Slack)
- [ ] Test alert delivery

**Monitoring:** Error count, error rate, unique errors  
**Free Tier:** 5K errors/month  
**Upgrade Trigger:** Approaching 4K errors/month  
**Upgrade Cost:** $26/month Team

---

## 7. Environment Variables Setup

**Purpose:** Centralize and secure all API keys and secrets

- [ ] Create `.env.local` file in project root
- [ ] Add `.env.local` to .gitignore (verify)
- [ ] Create `.env.example` template file
- [ ] Add all service credentials to .env.local:
  ```
  # Supabase
  NEXT_PUBLIC_SUPABASE_URL=
  NEXT_PUBLIC_SUPABASE_ANON_KEY=
  SUPABASE_SERVICE_ROLE_KEY=
  
  # Clerk (if using)
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
  CLERK_SECRET_KEY=
  
  # Sentry
  SENTRY_DSN=
  NEXT_PUBLIC_SENTRY_DSN=
  SENTRY_AUTH_TOKEN=
  
  # Cloudflare R2 (if using)
  R2_ACCOUNT_ID=
  R2_ACCESS_KEY_ID=
  R2_SECRET_ACCESS_KEY=
  R2_BUCKET_NAME=
  ```
- [ ] Add all variables to Vercel dashboard:
  - [ ] Go to Project Settings > Environment Variables
  - [ ] Add each variable
  - [ ] Set scope (Production, Preview, Development)
- [ ] Document each variable's purpose in README
- [ ] Test local development with .env.local
- [ ] Test Vercel deployment with environment variables
- [ ] Verify no secrets in git history: `git log -p | grep -i "secret\|key\|password"`

**Security Note:** Never commit .env.local to git!

---

## 8. Monitoring & Alerts

**Purpose:** Proactive monitoring to prevent service disruptions

- [ ] Create monitoring dashboard bookmarks:
  - [ ] Vercel Dashboard
  - [ ] Supabase Dashboard
  - [ ] Cloudflare Dashboard
  - [ ] Sentry Dashboard
  - [ ] Clerk Dashboard (if using)
- [ ] Set up alerts in Vercel:
  - [ ] Build failures
  - [ ] Deployment errors
  - [ ] Configure webhook/email notifications
- [ ] Set up alerts in Supabase:
  - [ ] Database size >400MB (80% of free tier)
  - [ ] Slow queries (>1 second)
  - [ ] High CPU usage
- [ ] Set up alerts in Sentry:
  - [ ] Already configured in section 6
- [ ] Set up storage monitoring:
  - [ ] Approaching 80% of storage limit
  - [ ] Bandwidth approaching limit
- [ ] Set up auth monitoring:
  - [ ] Failed login rate spikes
  - [ ] Unusual authentication patterns
- [ ] Create `monitoring_checklist.md` document
- [ ] Schedule weekly metrics review (Fridays)
- [ ] Schedule monthly usage review (1st of month)
- [ ] Document escalation procedures
- [ ] Test alert system with simulated events

---

## 9. Documentation & Cost Tracking

**Purpose:** Maintain infrastructure knowledge and budget awareness

- [ ] Create `infrastructure_costs.csv` (already exists - verify/update)
- [ ] Create `infrastructure_plan.md` (already exists - verify/update)
- [ ] Document all service tiers and limits
- [ ] Document upgrade triggers:
  - [ ] User count: >8K MAU for Clerk
  - [ ] Database: >400MB for Supabase
  - [ ] Storage: >800MB for Supabase Storage
  - [ ] Bandwidth: >90GB/month for Vercel
- [ ] Create architecture diagram (optional, use draw.io or similar)
- [ ] Document service dependencies
- [ ] Create infrastructure changelog
- [ ] Set up monthly cost review:
  - [ ] Check actual usage vs estimates
  - [ ] Project next month's costs
  - [ ] Flag approaching limits
- [ ] Update README.md with infrastructure section
- [ ] Document local development setup
- [ ] Document deployment process
- [ ] Create incident response playbook (basic)

---

## 10. Initial Deployment & Testing

**Purpose:** Verify all services work together in production

- [ ] Commit all code changes
- [ ] Push to GitHub master branch
- [ ] Verify Vercel deployment triggered
- [ ] Wait for build to complete
- [ ] Visit production URL
- [ ] Test production deployment:
  - [ ] Homepage loads
  - [ ] 3D viewport renders
  - [ ] No console errors
- [ ] Test authentication flow (if implemented):
  - [ ] Sign up works
  - [ ] Login works
  - [ ] Logout works
  - [ ] Protected routes work
- [ ] Test database connection:
  - [ ] Can fetch data
  - [ ] Can create records
  - [ ] Can update records
  - [ ] Can delete records
- [ ] Test file storage (if implemented):
  - [ ] Can upload files
  - [ ] Can retrieve files
  - [ ] Files serve correctly
- [ ] Verify Sentry integration:
  - [ ] Check Sentry dashboard for deployment event
  - [ ] Throw test error and verify it appears
  - [ ] Check source maps working
- [ ] Test from different devices/browsers:
  - [ ] Chrome
  - [ ] Firefox
  - [ ] Safari
  - [ ] Mobile browser
- [ ] Run Lighthouse audit
- [ ] Document any issues found
- [ ] Fix critical issues
- [ ] Re-deploy and re-test

---

## 11. Security Hardening (Optional but Recommended)

**Purpose:** Basic security best practices

- [ ] Enable HTTPS only (automatic with Vercel)
- [ ] Configure Content Security Policy headers
- [ ] Set up CORS properly for API routes
- [ ] Enable rate limiting on API endpoints
- [ ] Configure Supabase RLS policies properly
- [ ] Audit public vs private buckets
- [ ] Enable 2FA on all service accounts:
  - [ ] GitHub
  - [ ] Vercel
  - [ ] Supabase
  - [ ] Cloudflare
  - [ ] Sentry
  - [ ] Clerk (if using)
- [ ] Review and rotate API keys quarterly
- [ ] Set up security scanning (GitHub Dependabot)
- [ ] Document security procedures

---

## Success Criteria

- [ ] All services created and configured
- [ ] Application deploys successfully to Vercel
- [ ] All environment variables set correctly
- [ ] Database connected and operational
- [ ] File storage working (upload/download)
- [ ] Authentication working (if implemented)
- [ ] Error monitoring active in Sentry
- [ ] Monitoring alerts configured
- [ ] Documentation complete and up-to-date
- [ ] No secrets exposed in code
- [ ] Production URL accessible and functional
- [ ] All team members have access to dashboards

---

## Cost Summary

| Service | Free Tier | Phase 1-3 Cost | Scale Cost |
|---------|-----------|----------------|------------|
| Vercel | 100GB/month | $0 | $20/month |
| Clerk/Auth | 10K MAU | $0 | $0-25/month |
| Supabase | 500MB DB | $0 | $25/month |
| Storage | 1GB-10GB | $0 | $5-25/month |
| Cloudflare | Generous | $0 | $0 |
| Sentry | 5K errors | $0 | $26/month |
| **Total** | | **$0/month** | **$30-50/month** |

---

## Notes

- Most services offer student/startup credits - check if eligible
- Free tiers are sufficient for Phase 1-3 (development & beta)
- Plan to upgrade around Month 4-6 or at 100+ active users
- Monitor usage weekly to avoid surprise limits
- Keep backup exports of database and critical data
- Document all architectural decisions in project wiki/notes

---

**Next Steps After Infrastructure Setup:**
- Move to Week 1-2 tasks (E, F, G)
- Begin implementing core editor features
- Connect frontend to backend services
- Continue with Phase 1 development plan
