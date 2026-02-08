# RoboMill Backlog

Tasks to complete when time permits.

---

## Ensure Clerk Authentication Consistency Across All Pages

**Priority:** Medium  
**Estimated Time:** 30 minutes  
**Dependencies:** Clerk integration working

### Description:

Verify that all pages requiring authentication properly check user state and handle unauthenticated users consistently. Currently auth checks are added to upload flows, but other protected features may need similar guards.

### Pages to Review:

1. **Homepage (`/`)** - Editor page
   - ✅ Upload bits via drag-drop (auth check added)
   - Check if saving avatars requires auth
   - Check if exporting requires auth

2. **Avatars Page (`/avatars`)** - Gallery page
   - Check if viewing saved avatars requires auth
   - Check if editing/deleting avatars requires auth
   - Consider: should guests be able to view but not modify?

3. **Bits Page (`/bits`)** - Custom bits library
   - ✅ Upload bits (auth check added)
   - ✅ Delete bits (API route has auth)
   - Check if viewing requires auth or show empty state for guests

4. **API Routes**
   - ✅ `/api/upload-bit` - has auth check
   - ✅ `/api/delete-bit/[bitId]` - has auth check
   - `/api/user-bits` - verify auth handling
   - Other routes as needed

### Consistency Checklist:

- [ ] All upload/modify actions show consistent "Sign in required" message
- [ ] Guest users see helpful messaging about what they can do vs what requires auth
- [ ] Navigation links work for both guests and authenticated users
- [ ] Error boundaries handle auth errors gracefully
- [ ] Loading states while checking auth are handled smoothly

### Implementation Notes:

- Use `useUser()` hook from `@clerk/nextjs` consistently
- Use same toast pattern: `toast.error('Sign in required', { description: 'Please sign in to...' })`
- Consider showing sign-in button in toasts for better UX
- Document which features are guest-accessible vs auth-required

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

## Optimize Lighting for Gaussian Splat Environment

**Priority:** Low  
**Estimated Time:** 20 minutes  

### Description:

Gaussian splats have baked lighting. Review and potentially reduce current directional light intensities (0.8 + 0.3) to prevent over-lighting the scene while maintaining good character illumination.

### Tasks:

- [ ] Test different directional light intensity values
- [ ] Compare scene appearance with splat environment
- [ ] Document optimal lighting settings
- [ ] Consider separate lighting profiles for with/without splat environment

---

## Custom Profile Image Upload (Supabase Storage)

**Priority:** Low  
**Estimated Time:** 1-2 hours  
**Dependencies:** User profile page, Supabase storage

### Description:

Replace the Clerk-provided profile image with a custom user-uploaded profile image stored in Supabase storage. Currently the profile page uses Clerk's built-in `user.imageUrl` which is managed through Clerk's `<UserProfile>` modal. This backlog item would add a dedicated upload flow within the RoboMill profile page itself.

### Tasks:

- [ ] Create `profile-images` bucket in Supabase storage with RLS policies
- [ ] Add API route `POST /api/profile-image` for image upload (resize to 256x256, webp conversion)
- [ ] Add API route `DELETE /api/profile-image` for image removal
- [ ] Add `profile_image_url` column to users table (or a new `user_profiles` table)
- [ ] Build click-to-upload UI on the profile page avatar circle (file picker + crop modal)
- [ ] Display custom image with fallback to Clerk's `user.imageUrl`
- [ ] Add image size validation (max 2MB) and format validation (jpg/png/webp)
- [ ] Handle image deletion (revert to Clerk default)

### Technical Notes:

- Use `sharp` or browser-side canvas for resize/crop
- Store as `{userId}/profile.webp` in Supabase storage bucket
- RLS policy: users can only read/write their own profile image
- Consider adding a simple crop/circular-preview UI before upload

---

## User-Placeable Gaussian Splat Bits

**Priority:** Medium  
**Estimated Time:** 2 hours  

### Description:

Extend the bit system to support splat objects alongside GLB models. Allow users to upload, place, and attach splat files to bones with full transform controls.

### Features:

- [ ] New bit type: `type: 'splat'`
- [ ] Splat file upload flow similar to GLB upload
- [ ] Bone parenting support for splat bits
- [ ] Transform controls (translate/rotate/scale)
- [ ] Save/load splat bit placements with avatars
- [ ] Splat thumbnail generation for bit catalog

### Technical Requirements:

- Extend `PlacedBit` interface to support splat type
- Add `.ply` file validation in upload API
- Create `SplatBit.tsx` component analogous to `BitModel.tsx`
- Reuse existing transform and parenting systems
- Update avatar serialization to include splat bits

---
