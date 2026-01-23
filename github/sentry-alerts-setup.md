# Sentry Alerts Configuration Guide

## Overview
This guide covers configuring three critical alert types in Sentry to proactively monitor RoboMill's health and performance.

## Prerequisites
- Sentry project configured with DSN
- Sentry receiving events from production (verify at [sentry.io](https://sentry.io))
- Email notification channel ready (or Slack integration if preferred)

---

## Alert Types Overview

| Alert Type | Trigger Condition | Response Time | Priority |
|------------|-------------------|---------------|----------|
| New Issues | Any new error type appears | Immediate | High |
| Error Rate Spikes | >10 errors/minute | 5 minutes | Critical |
| Performance Degradation | P95 >2 seconds | 15 minutes | Medium |

---

## Alert 1: New Issues (Immediate Notification)

### Purpose
Get notified immediately when a new type of error occurs that hasn't been seen before. This helps catch new bugs introduced by deployments.

### Configuration Steps

1. **Navigate to Alerts**
   - Go to [sentry.io](https://sentry.io)
   - Select your **RoboMill** project
   - Click **Alerts** in the left sidebar
   - Click **Create Alert** or **Create Alert Rule**

2. **Choose Alert Type**
   - Select **Issues** (not Performance or Custom Metrics)
   - Click **Set Conditions**

3. **Configure Conditions**
   - **When:** Select "A new issue is created"
   - **Environment:** Select "production" (or "All Environments" if you want alerts from preview too)
   - **Filter by:** Leave empty to catch all new issues, or add filters like:
     - `level:error` (only errors, not warnings)
     - `handled:no` (only unhandled errors)

4. **Set Action Frequency**
   - **Perform action:** "immediately" or "every time"
   - This ensures you're notified right away

5. **Choose Actions**
   - **Send notification to:** Select your notification method:
     - ✅ Email (your Sentry account email)
     - Slack (if integrated - requires Slack workspace connection)
     - PagerDuty (for critical production systems)
   - **Optional:** Add multiple notification channels

6. **Name and Save**
   - **Alert name:** "New Issue Detected"
   - **Team:** Default or assign to specific team
   - **Owner:** Yourself
   - Click **Save Rule**

### Testing the Alert

**Method 1: Using the Test Page**
```javascript
// Visit https://robo-mill.vercel.app/sentry-test
// Modify the error message each time to create a "new" issue:

// Test 1
throw new Error('Test alert new issue 1')

// Test 2 (different message = new issue)
throw new Error('Test alert new issue 2')
```

**Method 2: API Route Test**
1. Create a temporary API route that throws unique errors
2. Deploy to production
3. Call the route with different parameters
4. Delete the route after testing

**Expected Result:**
- Email notification within 1-2 minutes
- Subject: "New Issue: [Error message]"
- Body includes stack trace and event details

---

## Alert 2: Error Rate Spikes (>10 errors/minute)

### Purpose
Detect sudden increases in error frequency that may indicate a systemic issue, deployment problem, or attack.

### Configuration Steps

1. **Navigate to Alerts**
   - Go to Sentry → **Alerts** → **Create Alert Rule**

2. **Choose Alert Type**
   - Select **Issues** 
   - Click **Set Conditions**

3. **Configure Conditions**
   - **When:** Select "The number of errors"
   - **Comparison:** "is greater than"
   - **Threshold:** `10`
   - **Time Window:** "in 1 minute"
   - **Environment:** "production"
   - **Optional Filters:**
     - `level:error` (exclude warnings)
     - `!message:*test*` (exclude test errors)

4. **Set Action Frequency**
   - **Perform action:** "Once per minute" or "Once per issue"
   - **Don't send more than:** "1 notification every 5 minutes"
   - This prevents alert spam during incidents

5. **Choose Actions**
   - **Send notification to:** 
     - ✅ Email
     - ✅ Slack (recommended for faster response)
   - **Optional:** Create an issue in GitHub automatically

6. **Name and Save**
   - **Alert name:** "Error Rate Spike >10/min"
   - **Team:** Default
   - **Owner:** Yourself
   - Click **Save Rule**

### Testing the Alert

**Method 1: Load Test Script**
```javascript
// Create test-error-spike.ts in your local environment
async function generateErrorSpike() {
  for (let i = 0; i < 15; i++) {
    try {
      throw new Error(`Spike test error ${i}`)
    } catch (error) {
      // Send to Sentry
      Sentry.captureException(error)
    }
    await new Promise(resolve => setTimeout(resolve, 100)) // 100ms delay
  }
}

// Run this function to generate 15 errors in ~1.5 seconds
generateErrorSpike()
```

**Method 2: Playwright Test**
```javascript
// Add to tests/error-spike.spec.ts
test('trigger error spike alert', async ({ page }) => {
  for (let i = 0; i < 15; i++) {
    await page.goto('https://robo-mill.vercel.app/sentry-test')
    await page.click('button:text("Throw Error")')
    await page.waitForTimeout(100)
  }
})
```

**Method 3: Manual Testing** (Quick & Simple)
1. Visit https://robo-mill.vercel.app/sentry-test
2. Click "Throw Error" button 12+ times within 60 seconds
3. Wait 2-3 minutes for alert to process

**Expected Result:**
- Email/Slack notification within 5 minutes
- Subject: "Error Rate Spike >10/min"
- Includes error count and timeframe
- Link to Sentry issue stream

---

## Alert 3: Performance Degradation (P95 >2 seconds)

### Purpose
Detect when application performance degrades, ensuring good user experience. P95 means 95% of requests should complete faster than 2 seconds.

### Configuration Steps

1. **Navigate to Alerts**
   - Go to Sentry → **Alerts** → **Create Alert Rule**

2. **Choose Alert Type**
   - Select **Performance** (not Issues)
   - Click **Set Conditions**

3. **Configure Conditions**
   - **When:** "The percentile of a transaction duration"
   - **Transaction:** "All transactions" (or filter specific pages like `/avatars`)
   - **Percentile:** "p95"
   - **Comparison:** "is greater than"
   - **Threshold:** `2000` (milliseconds = 2 seconds)
   - **Time Window:** "in 15 minutes"
   - **Environment:** "production"

4. **Set Action Frequency**
   - **Perform action:** "Once every 15 minutes"
   - **Don't send more than:** "1 notification every 30 minutes"
   - Prevents alert fatigue during known slow periods

5. **Choose Actions**
   - **Send notification to:**
     - ✅ Email
     - Slack (optional but recommended)
   - **Optional:** Tag specific team members

6. **Name and Save**
   - **Alert name:** "Performance Degradation P95 >2s"
   - **Team:** Default
   - **Owner:** Yourself
   - Click **Save Rule**

### Testing the Alert

**Method 1: Add Artificial Delay**
```typescript
// In app/api/test-db/route.ts or similar
export async function GET() {
  // Add 2.5 second delay
  await new Promise(resolve => setTimeout(resolve, 2500))
  
  return Response.json({ message: 'Slow response' })
}
```

**Method 2: Load Test with Playwright**
```javascript
// tests/performance-test.spec.ts
test('trigger performance alert', async ({ page }) => {
  // Call slow endpoint repeatedly
  for (let i = 0; i < 20; i++) {
    await page.goto('https://robo-mill.vercel.app/api/slow-endpoint')
    await page.waitForTimeout(3000) // Wait 3 seconds each
  }
})
```

**Method 3: Database Query Slowdown** (Realistic Test)
```sql
-- Temporarily remove indexes in Supabase
-- This will slow down queries naturally
DROP INDEX IF EXISTS idx_avatars_user_id;

-- Make some requests to /avatars page
-- Then restore the index
CREATE INDEX idx_avatars_user_id ON avatars(user_id);
```

**Expected Result:**
- Email notification within 15-20 minutes
- Subject: "Performance Degradation P95 >2s"
- Includes transaction details and P95 value
- Link to Performance tab in Sentry

**Important:** Remove test delays/index drops immediately after testing!

---

## Alert Configuration Summary

| Alert Name | Condition | Threshold | Time Window | Frequency |
|------------|-----------|-----------|-------------|-----------|
| New Issue Detected | New issue created | N/A | Immediate | Every time |
| Error Rate Spike | Error count | >10 errors | 1 minute | Every 5 min |
| Performance Degradation | P95 duration | >2000ms | 15 minutes | Every 30 min |

---

## Verification Checklist

After configuring all alerts:

- [ ] All 3 alert rules created in Sentry dashboard
- [ ] Email notifications configured for each alert
- [ ] Alert owners assigned
- [ ] Production environment selected for all alerts
- [ ] "New Issue" alert tested and notification received
- [ ] "Error Rate Spike" alert tested and notification received
- [ ] "Performance Degradation" alert tested and notification received
- [ ] Alert frequency limits set to prevent spam
- [ ] Team members notified about alert system

---

## Troubleshooting

### No Alerts Received

**Check Alert Status:**
1. Go to Sentry → Alerts → Alert Rules
2. Verify rules show "Active" status
3. Check "Alert History" tab to see if alerts fired

**Check Notification Settings:**
1. Go to Sentry → Settings → Account → Notifications
2. Verify email notifications are enabled
3. Check spam folder for Sentry emails

**Check Alert Conditions:**
1. Verify the test actually met the threshold
2. Check environment filter matches your deployment
3. Review alert history for any error messages

### Too Many False Positives

**For Error Rate Spikes:**
- Increase threshold from 10 to 20 errors/minute
- Adjust time window from 1 to 5 minutes
- Add filters to exclude expected errors (like 404s)

**For Performance Alerts:**
- Adjust P95 threshold from 2s to 3s
- Filter specific slow transactions only
- Exclude known slow endpoints (file uploads, exports)

### Alert Fatigue

**Solutions:**
- Increase action frequency limits
- Use Slack channels instead of direct DMs
- Create digest notifications (once per hour)
- Mute alerts during maintenance windows

---

## Best Practices

1. **Start Conservative:** Begin with higher thresholds and tighten gradually
2. **Review Weekly:** Check Alert History every Friday for patterns
3. **Update After Incidents:** Adjust thresholds based on real incidents
4. **Document Response:** Create runbooks for each alert type
5. **Test Regularly:** Test alerts monthly to ensure they still work

---

## Alert Response Procedures

### When "New Issue" Alert Fires
1. Check Sentry dashboard for error details
2. Review stack trace and breadcrumbs
3. Determine if it's a real bug or false positive
4. Create GitHub issue if action required
5. Deploy fix if critical

### When "Error Rate Spike" Alert Fires
1. **Immediate:** Check if production is down
2. Review recent deployments (last 30 minutes)
3. Check for DDoS or bot activity
4. Consider rollback if recent deployment
5. Investigate root cause in Sentry

### When "Performance Degradation" Alert Fires
1. Check Vercel deployment logs
2. Review database query performance in Supabase
3. Check CDN cache hit rates
4. Identify slow transactions in Sentry Performance tab
5. Optimize queries or add caching if needed

---

## Next Steps

After configuring alerts:

1. ✅ **Configure Vercel Environment Variables** - See `sentry-vercel-setup.md`
2. Set up Slack integration for faster notifications (optional)
3. Create incident response runbook
4. Schedule monthly alert review meetings
5. Consider PagerDuty integration for 24/7 monitoring

---

## Additional Resources

- [Sentry Alerts Documentation](https://docs.sentry.io/product/alerts/)
- [Alert Best Practices](https://docs.sentry.io/product/alerts/best-practices/)
- [Sentry Slack Integration](https://docs.sentry.io/product/integrations/notification-incidents/slack/)
- [Performance Monitoring](https://docs.sentry.io/product/performance/)

---

## Free Tier Limitations

- **5K errors/month** - Monitor usage to stay within limits
- **10 alert rules** - More than enough for Phase 1-3
- **Email & Slack notifications** - Included in free tier
- **No SMS notifications** - Upgrade to Team plan if needed ($26/month)

Consider upgrading if you approach 4K errors/month or need advanced features.
