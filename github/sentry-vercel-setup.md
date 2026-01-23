# Sentry Vercel Configuration Guide

## Overview
This guide walks through adding the Sentry DSN to Vercel environment variables to enable error monitoring in production.

## Prerequisites
- Sentry project already created for RoboMill
- Vercel project deployed (`robo-mill.vercel.app`)
- Sentry DSN available from project settings

---

## Step 1: Locate Your Sentry DSN

Your Sentry DSN has already been retrieved and is:
```
https://ede5d1bb0ebba54b8b876863fc560edb@o4510749739188224.ingest.us.sentry.io/4510749741481984
```

**To find it again if needed:**
1. Go to [sentry.io](https://sentry.io)
2. Navigate to **Settings** > **Projects** > **RoboMill**
3. Click **Client Keys (DSN)**
4. Copy the **DSN** value

---

## Step 2: Add DSN to Vercel Environment Variables

### Access Vercel Dashboard
1. Navigate to: https://vercel.com/justinrfischers-projects/robo-mill/settings/environment-variables
2. Or go to your Vercel dashboard → **robo-mill** project → **Settings** → **Environment Variables**

### Add the Variable
1. Click **Add New** or **Add Environment Variable**
2. Fill in the details:
   - **Key:** `NEXT_PUBLIC_SENTRY_DSN`
   - **Value:** `https://ede5d1bb0ebba54b8b876863fc560edb@o4510749739188224.ingest.us.sentry.io/4510749741481984`
   - **Environments:** Select all three:
     - ✅ Production
     - ✅ Preview
     - ✅ Development
3. Click **Save**

### Why NEXT_PUBLIC prefix?
The `NEXT_PUBLIC_` prefix makes the variable accessible in browser-side code. Sentry needs this to capture client-side errors.

---

## Step 3: Redeploy Application

After adding the environment variable, trigger a new deployment:

### Option A: Push to GitHub (Recommended)
```bash
git add .
git commit -m "Configure Sentry for production"
git push origin master
```
Vercel will automatically deploy with the new environment variable.

### Option B: Manual Redeploy
1. Go to **Deployments** tab in Vercel
2. Find the latest deployment
3. Click **⋯** (three dots) → **Redeploy**

---

## Step 4: Verify Configuration

### Check Environment Variable
1. Go to Vercel Dashboard → **Settings** → **Environment Variables**
2. Verify `NEXT_PUBLIC_SENTRY_DSN` appears with value starting with `https://...`
3. Confirm it's enabled for all environments

### Test Error Reporting
1. Visit your production site: https://robo-mill.vercel.app/sentry-test
2. Click the "Throw Error" button
3. Within 1-2 minutes, check your Sentry dashboard at [sentry.io](https://sentry.io)
4. You should see the test error appear in the **Issues** list

### Check Deployment Logs
1. Go to **Deployments** → Select latest deployment
2. Click **View Function Logs**
3. Look for Sentry initialization messages (no errors should appear)

---

## Verification Checklist

- [ ] `NEXT_PUBLIC_SENTRY_DSN` added to Vercel
- [ ] Variable enabled for Production, Preview, and Development
- [ ] Application redeployed after adding variable
- [ ] Test error appears in Sentry dashboard
- [ ] No Sentry-related errors in deployment logs

---

## Troubleshooting

### Error: "Sentry DSN not configured"
**Problem:** Environment variable not loaded in production

**Solution:**
1. Double-check the variable name is exactly `NEXT_PUBLIC_SENTRY_DSN` (case-sensitive)
2. Ensure "Production" environment is checked
3. Redeploy the application

### Errors not appearing in Sentry
**Problem:** Events not being sent to Sentry

**Solution:**
1. Check the DSN value is correct (no extra spaces or characters)
2. Verify the DSN starts with `https://`
3. Test locally first: Set the same variable in `.env.local` and run `npm run dev`
4. Check browser console for Sentry-related errors
5. Ensure Sentry sample rate is not 0 in config files

### "Invalid DSN" error
**Problem:** DSN format is incorrect

**Solution:**
1. Copy the DSN directly from Sentry dashboard (don't type it)
2. Ensure the entire URL is included including the project ID at the end
3. No quotes or backticks around the value in Vercel

---

## Next Steps

After successfully configuring Sentry in Vercel:

1. ✅ **Configure Alert Rules** - See `sentry-alerts-setup.md`
2. Set up notification channels (email/Slack)
3. Review error sampling rates if experiencing high error volumes
4. Configure source maps for better stack traces (already done)

---

## Additional Resources

- [Vercel Environment Variables Documentation](https://vercel.com/docs/environment-variables)
- [Sentry Next.js Integration](https://docs.sentry.io/platforms/javascript/guides/nextjs/)
- [Sentry Configuration Options](https://docs.sentry.io/platforms/javascript/configuration/)

---

## Notes

- The DSN is safe to expose in client-side code (it's already public)
- Free tier includes 5K errors/month
- Monitor usage in Sentry dashboard to avoid hitting limits
- Consider upgrading to Team plan ($26/month) if approaching 4K errors/month
