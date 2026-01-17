# Infrastructure Monitoring Checklist

Use this checklist to track infrastructure usage and avoid unexpected costs.

## Setup (Week 1-2)

- [ ] Create Vercel account and link GitHub repo
- [ ] Create Clerk account (or Supabase for auth)
- [ ] Create Supabase project
- [ ] Create Cloudflare account
- [ ] Create Sentry account
- [ ] Add all service credentials to `.env.local` (DO NOT COMMIT)
- [ ] Add `.env.local` to `.gitignore` (should already be there)
- [ ] Document all service URLs and project IDs in team notes

## Weekly Monitoring (During Development)

- [ ] Check Vercel deployment status and bandwidth
- [ ] Check Sentry error count (should be low during dev)
- [ ] Monitor Supabase database size (run SQL query below)
- [ ] Review any unusual activity or errors

**Supabase DB Size Query:**
```sql
SELECT 
  pg_size_pretty(pg_database_size('postgres')) as db_size,
  pg_size_pretty(pg_total_relation_size('public.*')) as tables_size;
```

## Pre-Launch Checklist (Week 8-10)

- [ ] Set up billing alerts:
  - [ ] Vercel: Email notifications for deployments
  - [ ] Clerk: Alert at 8K MAU (80% of free tier)
  - [ ] Supabase: Alert at 400MB DB, 800MB storage (80% of limits)
  - [ ] Sentry: Alert at 4K errors/month (80% of limit)
- [ ] Enable Vercel Analytics (free on all plans)
- [ ] Set up Sentry error rate alerts (> 100 errors/hour = investigate)
- [ ] Create backup plan:
  - [ ] Database: Weekly manual exports to local or S3
  - [ ] Assets: Mirror critical bits to backup storage
- [ ] Document rollback procedures
- [ ] Create status page or monitoring dashboard (optional: UptimeRobot free tier)

## Monthly Monitoring (Post-Launch)

### Vercel
- [ ] Login to dashboard and check:
  - [ ] Bandwidth usage (100GB free limit)
  - [ ] Number of deployments
  - [ ] Build minutes (6000 free/month)
- [ ] Trigger: If near limits, consider Pro ($20/month)

### Clerk (or Supabase Auth)
- [ ] Check MAU count in dashboard
- [ ] Trigger: If > 8K MAU, prepare to upgrade ($25/month Pro)

### Supabase
- [ ] Database size (run query above)
- [ ] Storage usage (check dashboard)
- [ ] Bandwidth usage (check dashboard)
- [ ] API requests (unlimited free, but monitor for abuse)
- [ ] Trigger: 
  - [ ] If DB > 400MB, prepare to upgrade ($25/month Pro)
  - [ ] If Storage > 10GB, migrate to Cloudflare R2

### Cloudflare
- [ ] CDN bandwidth (unlimited free, no concerns)
- [ ] R2 storage (if using, check 10GB free limit)

### Sentry
- [ ] Error count (5K/month free limit)
- [ ] Top errors by frequency
- [ ] Action: Fix errors causing high volume before upgrading
- [ ] Trigger: If > 4K errors/month consistently, upgrade ($26/month Team)

### Stripe (Post-Payments Launch)
- [ ] Transaction volume
- [ ] Fee percentage (track for budget)
- [ ] Payout schedule
- [ ] Chargeback or dispute rate

## Quarterly Review

- [ ] Calculate total infrastructure cost
- [ ] Calculate cost as % of revenue
- [ ] Review user growth trajectory
- [ ] Evaluate if any services should be switched/optimized
- [ ] Update cost projections for next quarter
- [ ] Review this checklist and update as needed

## Cost Thresholds & Actions

| Threshold | Action |
|-----------|--------|
| $0/month | ✅ All free tiers, keep monitoring |
| $20-50/month | Upgrade Vercel Pro (commercial use) |
| $50-100/month | Likely Clerk + Supabase + Sentry upgrades |
| $100-200/month | Good problem to have! Review optimization strategies |
| $200+/month | Consider alternative hosting or database providers |

## Emergency Contacts

- Vercel Support: https://vercel.com/support (email for free tier)
- Clerk Support: https://clerk.com/support (Slack community)
- Supabase Support: https://supabase.com/support (Discord community)
- Sentry Support: https://sentry.io/support (docs + forum)
- Stripe Support: https://support.stripe.com (live chat for businesses)

## Notes

- Keep this checklist updated as services change
- Document any outages or issues
- Track manual interventions (e.g., clearing cache, restarting DB)
- Review usage patterns monthly to predict future costs
