# RoboMill Backlog

Tasks to complete when time permits.

---

## Sentry Alert Configuration

**Priority:** Medium  
**Estimated Time:** 15 minutes  
**Dependencies:** Sentry error monitoring already working

### Steps:

#### 1. Set up Alert Rules

Go to https://sentry.io/organizations/robomill/projects/javascript-nextjs/alerts/rules/

**Create Alert #1: New Issues**
1. Click "Create Alert"
2. Choose "Issues"
3. Set conditions:
   - **When:** "A new issue is created"
   - **If:** "The issue's level is equal to" → Select "error" and "fatal"
4. **Then:** "Send a notification via" → Select "Email" and your email
5. Name it: "New Error Issues"
6. Click "Save Rule"

**Create Alert #2: Error Rate Spike**
1. Click "Create Alert" again
2. Choose "Issues"
3. Set conditions:
   - **When:** "The issue is seen more than" → Enter `10` → "times in" → `1 minute`
   - **If:** "The issue's level is equal to" → Select "error"
4. **Then:** "Send a notification via" → Email
5. Name it: "Error Rate Spike (>10/min)"
6. Click "Save Rule"

**Create Alert #3: Performance Degradation**
1. Click "Create Alert"
2. Choose "Metric Alert"
3. Set conditions:
   - **When:** "avg(transaction.duration)" → "is above" → `3000` (ms)
   - **For at least:** "1 minute"
4. **Then:** Send notification via Email
5. Name it: "Slow Response Times"
6. Click "Save Rule"

#### 2. Configure Notification Channels

Go to https://sentry.io/settings/robomill/projects/javascript-nextjs/alerts/

- Verify your email is confirmed
- Optionally add Slack integration under "Integrations"

#### 3. Test Alert Delivery

Visit http://localhost:3000/sentry-test and trigger errors to test notifications

#### 4. Update Phase 1 TODO

Mark alert configuration steps as complete in `phase1_infra_todo.md`

---

## Add Sentry DSN to Vercel

**Priority:** High  
**Estimated Time:** 5 minutes  
**Dependencies:** Vercel project deployed

### Steps:

1. Visit https://vercel.com/justinrfischers-projects/robo-mill/settings/environment-variables
2. Add environment variable:
   - **Name:** `NEXT_PUBLIC_SENTRY_DSN`
   - **Value:** `https://ede5d1bb0ebba54b8b876863fc560edb@o4510749739188224.ingest.us.sentry.io/4510749741481984`
   - **Environments:** Check all (Production, Preview, Development)
3. Redeploy your app to apply the changes

---
