# RoboMill - Claude Tasks (Remaining Work)

*Generated: January 23, 2026*  
*Based on: phase1_todo.md, phase2_todo.md, phase1_infra_todo.md*

This document consolidates all remaining tasks from Phase 1, Phase 2, and Infrastructure setup into actionable items for Claude.

---

## 🔴 Critical Priority (Do Next)

*No critical tasks at this time. Great work!*

---

## 🟡 High Priority (Week 1-2)

### 4. Create File Upload UI Component
**Context:** Supabase storage buckets exist but no UI to upload files  
**Task:**
- Create upload button component in bit library UI
- Add drag-and-drop zone for .glb files
- Show upload progress (percentage)
- Display file size validation (max 10MB per file)
- Show success/error toasts
- Update bit catalog after successful upload

**Files to Create:**
- `components/ui/FileUploadZone.tsx`
- Update `components/editor/BitLibrary.tsx`

**Reference:** `github/phase1_infra_todo.md` Section 4

---

### 5. Test and Fix Supabase Storage CORS (If Needed)
**Context:** CORS may be needed for direct browser uploads  
**Task:**
- Test file upload from UI (if it fails with CORS error, continue)
- If CORS error occurs:
  - Go to Supabase Dashboard → Storage → Settings
  - Add allowed origins: `http://localhost:3000`, `https://robo-mill.vercel.app`, `https://*.vercel.app`
  - Allowed methods: GET, POST, PUT, DELETE
  - Allowed headers: content-type, authorization, x-client-info
- Re-test upload

**Note:** Can skip if uploads work through API route without CORS issues

**Reference:** `github/phase1_infra_todo.md` Section 4

---

### 6. Add Environment Variables Documentation
**Context:** Many services configured but .env.local not documented  
**Task:**
- Update `.env.example` with all current variables:
  - Supabase (URL, anon key, service role key)
  - Clerk (publishable key, secret key)
  - Sentry (DSN, auth token)
- Add comments explaining each variable
- Document in README.md:
  - How to get each API key
  - Links to service dashboards
  - Setup instructions for new developers

**Files to Update:**
- `.env.example`
- `README.md`

**Reference:** `github/phase1_infra_todo.md` Section 7

---

### 7. Set Up Storage Monitoring Alerts
**Context:** Storage monitor endpoint exists but no active monitoring  
**Task:**
- Create cron job or monitoring script to check storage usage
- Options:
  - Vercel Cron Jobs (add to `vercel.json`)
  - External monitoring (UptimeRobot hitting `/api/storage-usage`)
- Alert when storage >80% (800MB / 1GB)
- Send notification via email or Discord webhook
- Update migration docs with alert instructions

**Files to Create:**
- `vercel.json` (if using Vercel Cron)
- Or external monitoring setup doc

**Reference:** `github/phase1_infra_todo.md` Section 4, Section 8

---

## 🟢 Medium Priority (Week 3-4)

### 8. Implement Joint Selection UI Dropdown
**Context:** Can place bits on joints by clicking, but no dropdown selector  
**Task:**
- Add joint dropdown in properties panel
- List all 27 joints organized by type
- Show joint name and type
- Clicking joint in dropdown:
  - Highlights joint in viewport (glow effect)
  - Updates selected joint for next bit placement
- Show current selected joint name in UI

**Files to Update:**
- `components/editor/PropertiesPanel.tsx`
- `components/three/Skeleton.tsx` (add highlight support)

**Reference:** `github/phase1_todo.md` Section K

---

### 9. Add Compatible Joint Highlighting
**Context:** All joints glow on hover, but should only show compatible ones  
**Task:**
- Add `compatibleJointTypes` to bit catalog entries
- Filter skeleton joint rendering based on selected bit
- Only show glow for compatible joints when bit is selected from library
- Show all joints when no bit selected
- Add tooltip showing why joint is incompatible (optional)

**Files to Update:**
- `lib/bitCatalog.ts` (add compatibleJointTypes field)
- `components/three/Skeleton.tsx` (filter joint rendering)
- `lib/skeleton.ts` (add compatibility checking utility)

**Reference:** `github/phase1_todo.md` Section K

---

### 10. Implement Multiple Bits Per Joint
**Context:** Currently only 1 bit per joint allowed  
**Task:**
- Update placement logic to allow multiple bits on same joint
- Add UI in properties panel to manage multiple bits at same location
- Add visual stacking or offset system:
  - Option 1: Small offset in local Y axis (+0.1 per bit)
  - Option 2: Show list with reorder buttons
- Update bit removal to handle multiple instances
- Test with 3-5 bits on same joint

**Files to Update:**
- `lib/avatarStore.ts` (remove unique joint constraint)
- `components/editor/PropertiesPanel.tsx` (show multiple bits list)
- `components/three/TransformableBit.tsx` (add stacking offset)

**Reference:** `github/phase1_todo.md` Backlog

---

### 11. Add Undo/Redo System
**Context:** No way to undo bit placement or transform changes  
**Task:**
- Create history stack in avatar store
- Track actions: placeBit, removeBit, updateTransform, updateMaterial
- Store previous state for each action
- Implement undo/redo functions
- Add keyboard shortcuts: Ctrl+Z (undo), Ctrl+Shift+Z (redo)
- Add undo/redo buttons to toolbar
- Limit history to 50 actions (configurable)

**Files to Create:**
- `lib/historyManager.ts`

**Files to Update:**
- `lib/avatarStore.ts` (integrate history)
- `components/editor/Navbar.tsx` (add undo/redo buttons)

**Reference:** `github/phase1_todo.md` Backlog

---

### 12. Add Bit Preview Ghost During Placement
**Context:** No visual feedback before clicking to place bit  
**Task:**
- When bit selected in library:
  - Show semi-transparent "ghost" of bit at hovered joint
  - Ghost follows mouse/joint hover
  - Ghost disappears when joint not hovered
- Add placement mode indicator in UI
- Allow Esc key to cancel placement mode
- Show "Click joint to place" instruction text

**Files to Update:**
- `components/three/Skeleton.tsx` (add ghost rendering)
- `lib/avatarStore.ts` (add placement mode state)
- `components/editor/BitLibrary.tsx` (set placement mode on bit click)

**Reference:** `github/phase1_todo.md` Backlog

---

### 13. Complete Phase 2 Manual Testing
**Context:** Many Phase 2 features built but not thoroughly tested  
**Task:**
- Test save/load workflows:
  - Create avatar → auto-save → close tab → reopen → verify recovery
  - Save to collection → load from gallery → verify identical
  - Export JSON → import JSON → verify identical
- Test edge cases:
  - Empty avatar (0 bits)
  - Large avatar (20+ bits)
  - Special characters in avatar name
  - Long avatar names (>100 chars)
- Test error scenarios:
  - Import invalid JSON
  - Import JSON with missing bits
  - Import JSON with future version
  - Storage quota exceeded
- Document bugs found
- Create GitHub issues for bugs

**Reference:** `github/phase2_todo.md` Section M

---

## 🔵 Low Priority (Week 5+)

### 14. Implement Drag-and-Drop Bit Placement
**Context:** Current placement requires clicking bit, then clicking joint  
**Task:**
- Add drag handlers to bit cards in library
- Show drag ghost while dragging
- Detect joint hover during drag
- Drop on joint to place bit
- Fall back to click-to-place if drag not supported
- Test on desktop and tablet

**Files to Update:**
- `components/editor/BitLibrary.tsx` (add drag handlers)
- `components/three/Skeleton.tsx` (detect drop targets)

**Reference:** `github/phase1_todo.md` Backlog

---

### 15. Add Keyboard Shortcuts Dialog
**Context:** Many shortcuts exist (W/E/R/F/A, Ctrl+S) but not documented in UI  
**Task:**
- Create keyboard shortcuts help dialog component
- List all shortcuts:
  - W - Translate mode
  - E - Rotate mode
  - R - Scale mode
  - F - Focus on selected
  - A - Frame all
  - Ctrl+S - Export
  - Ctrl+Z - Undo (when implemented)
  - Delete - Remove selected bit
- Add "?" button in navbar to open dialog
- Add "Shift+?" keyboard shortcut to open
- Style consistently with app theme

**Files to Create:**
- `components/ui/KeyboardShortcutsDialog.tsx`

**Files to Update:**
- `components/editor/Navbar.tsx` (add help button)

---

### 16. Optimize Performance for Large Avatars
**Context:** Performance not tested with many bits  
**Task:**
- Create test avatar with 50+ bits
- Profile rendering performance in Chrome DevTools
- Identify bottlenecks:
  - Too many draw calls?
  - Heavy re-renders?
  - Transform controls lag?
- Implement optimizations:
  - Memo components that don't need frequent updates
  - Use React.memo for BitModel
  - Consider mesh combining for same material
  - Add LOD (Level of Detail) for distant bits
- Target: 60fps with 50+ bits

**Reference:** `github/phase1_todo.md` Backlog

**Status:** ⏸️ BACKLOG (Deferred)

---

### 17. Implement Three.js Instancing for Repeated Bits
**Context:** Same bit placed multiple times renders separately  
**Task:**
- Detect when same bit ID used multiple times
- Use InstancedMesh for repeated bits
- Maintain per-instance transforms
- Test with 10 instances of same bit
- Measure performance improvement
- Document when instancing is beneficial (>5 instances)

**Files to Create:**
- `components/three/InstancedBit.tsx`

**Files to Update:**
- `components/three/Viewport.tsx` (use instanced rendering conditionally)

**Reference:** `github/phase1_todo.md` Backlog

---

### 18. Add Bit Scale Calculation System
**Context:** Bits may be wrong size for joints  
**Task:**
- Analyze bit dimensions relative to parent joint
- Calculate optimal default scale:
  - Head bits: 80% of head sphere size
  - Hand bits: 50% of hand sphere size
  - Torso bits: 100% of spine segment
- Add scale suggestions in properties panel
- Add "Auto-scale to fit joint" button
- Store recommended scales in bit catalog

**Files to Update:**
- `lib/bitCatalog.ts` (add recommendedScale field)
- `components/editor/PropertiesPanel.tsx` (add auto-scale button)
- `lib/skeleton.ts` (add scale calculation utilities)

**Reference:** `github/phase1_todo.md` Backlog

**Status:** ⏸️ BACKLOG (Deferred)

---

### 19. Create Monitoring Dashboard
**Context:** Multiple monitoring endpoints but no unified view  
**Task:**
- Create `/app/admin/monitoring/page.tsx` (protected route)
- Display metrics:
  - Storage usage (from `/api/storage-usage`)
  - Sentry error count (via API)
  - Deployment status (Vercel API)
  - Avatar collection count
  - Auto-save success rate
- Add refresh button
- Auto-refresh every 60 seconds
- Add charts for trends (optional)

**Files to Create:**
- `app/admin/monitoring/page.tsx`

**Reference:** `github/phase1_infra_todo.md` Section 8

---

### 20. Set Up Cloudflare CDN
**Context:** Assets currently served from Vercel/Supabase  
**Task:**
- Add domain to Cloudflare (if custom domain exists)
- Configure DNS settings
- Set up page rules:
  - Cache .glb files (1 month TTL)
  - Cache .jpg, .png (1 month TTL)
  - Bypass cache for /api/*
- Enable HTTP/3 and Brotli compression
- Test asset delivery
- Verify cache headers in browser
- Document CDN configuration

**Reference:** `github/phase1_infra_todo.md` Section 5

**Status:** ⏸️ BACKLOG (Deferred - needs custom domain)

---

### 21. Security Hardening
**Context:** Basic security in place but can improve  
**Task:**
- Configure Content Security Policy headers in next.config.ts
- Set up CORS properly for API routes
- Enable rate limiting on API endpoints (use Vercel Edge Config or Upstash)
- Enable 2FA on all service accounts:
  - GitHub ✅
  - Vercel
  - Supabase
  - Cloudflare
  - Sentry
  - Clerk
- Set up GitHub Dependabot for security scanning
- Document security procedures

**Reference:** `github/phase1_infra_todo.md` Section 11

---

## 📝 Documentation Tasks

### 22. Update Infrastructure Documentation
**Task:**
- Update `infrastructure_plan.md` with completed services
- Update `infrastructure_costs.csv` with actual usage
- Document current tier status for each service
- Update upgrade triggers based on actual usage patterns
- Add architecture diagram (draw.io or Excalidraw)

**Files to Update:**
- `github/infrastructure_plan.md`
- `github/infrastructure_costs.csv`

---

### 23. Create Developer Setup Guide
**Task:**
- Document complete local development setup:
  - Prerequisites (Node.js version, etc.)
  - Clone repository
  - Install dependencies
  - Configure .env.local
  - Run development server
- Document deployment process
- Add troubleshooting section
- Create video walkthrough (optional)

**Files to Create:**
- `docs/developer-setup.md`

---

### 24. Create User Documentation
**Task:**
- Write user guide for avatar creation:
  - How to place bits
  - How to use transform controls
  - How to change materials
  - How to save/load
  - How to export/import
- Add tooltips in UI for first-time users
- Create tutorial overlay (optional)
- Record demo video (optional)

**Files to Create:**
- `docs/user-guide.md`

---

## 🔄 Technical Debt

### 25. Fix TypeScript Any Types
**Task:**
- Search for `any` types in codebase
- Replace with proper types
- Add missing type definitions
- Run `tsc --noImplicitAny` to find issues

**Priority:** Low (functionality works, but improves type safety)

---

### 26. Add Automated Tests
**Task:**
- Set up Playwright tests for critical flows:
  - Bit placement
  - Transform controls
  - Save/load avatar
  - Export/import
- Add unit tests for utilities:
  - avatarSerializer
  - avatarSchema validation
  - skeleton utilities
- Set up CI to run tests on PRs

**Files to Create:**
- `tests/avatar-lifecycle.spec.ts`
- `tests/transform-controls.spec.ts`

---

### 27. Implement Proper Error Boundaries
**Task:**
- Add React Error Boundary components
- Wrap critical sections:
  - Viewport (Three.js rendering)
  - BitLibrary
  - PropertiesPanel
- Show user-friendly error messages
- Log errors to Sentry with context
- Add "Reload" button in error UI

**Files to Create:**
- `components/ui/ErrorBoundary.tsx` (generic)

**Files to Update:**
- Wrap components in `app/page.tsx`

---

## ✅ Completed Recently (Reference)

### ✅ 1. Remove Debug Console Logging
**Completed:** January 23, 2026  
**Summary:** Removed all console.log statements from FocusHelper and keyboard handlers in Viewport.tsx  
**Commit:** 6285d12

### ✅ 2. Complete Sentry Environment Variables in Vercel
**Completed:** January 23, 2026  
**Summary:** Created comprehensive setup guide for adding NEXT_PUBLIC_SENTRY_DSN to Vercel environment variables  
**Documentation:** `github/sentry-vercel-setup.md`  
**Commit:** 6285d12

### ✅ 3. Configure Sentry Alert Rules
**Completed:** January 23, 2026  
**Summary:** Created detailed guide for configuring 3 critical alert types (New Issues, Error Rate Spikes, Performance Degradation)  
**Documentation:** `github/sentry-alerts-setup.md`  
**Commit:** 6285d12

---

**Previous Completions:**

- ✅ Uniform scaling via center white box (TransformControls scaleUniform)
- ✅ Camera focus on "F" key (80% viewport fill)
- ✅ Frame all on "A" key (80% viewport fill for all objects)
- ✅ FocusHelper component for proper Three.js scene access
- ✅ Fixed duplicate useEffect blocks causing build errors
- ✅ Sentry integration working (errors appearing in dashboard)
- ✅ Debug mode disabled in Sentry

---

## 📊 Task Summary

| Priority | Count | Estimated Hours |
|----------|-------|-----------------|
| Critical | 0 | 0 hours |
| High | 4 | 10-16 hours |
| Medium | 6 | 30-40 hours |
| Low | 13 | 40-60 hours |
| Backlog | 3 | 20-35 hours |
| **Total** | **26** | **~100-150 hours** |

---

## 🎯 Recommended Next Steps

1. **Next Session:** Create file upload UI component for Supabase Storage
2. **Week 1-2:** Complete high priority infrastructure tasks (env vars documentation, storage monitoring)
3. **Week 3-4:** Focus on UX improvements (joint selection, undo/redo)
4. **Week 5+:** Performance optimization and advanced features

---

*This is a living document. Update as tasks are completed or priorities change.*
