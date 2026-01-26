# RoboMill - Claude Tasks (Remaining Work)

*Generated: January 23, 2026*  
*Updated: January 26, 2026*  
*Based on: phase1_todo.md, phase2_todo.md, phase1_infra_todo.md*

This document consolidates all remaining tasks from Phase 1, Phase 2, and Infrastructure setup into actionable items for Claude.

---

## 🔑 KEY PRINCIPLE: Scene Graph Export Over Runtime Fixes

**IMPORTANT:** All parenting, transforms, and hierarchy manipulations must be done in the Three.js scene graph, NOT as runtime visual fixes. The end goal is to export a GLB file with bits properly parented to bones in the hierarchy. Using `useFrame` to update positions or other runtime tricks won't work because the exported GLB needs the actual parent-child relationships in the scene graph.

**Why this matters:**
- Users download GLB files with their customized avatars
- The GLB must contain bits as children of bones
- Animation and transforms must work in the exported file
- Runtime positioning tricks don't get exported

---

## 🔴 Critical Priority (Do Next)

### 1. Simple Animation Playback
**Priority:** High  
**Estimated Time:** 4-6 hours  
**Status:** ✅ COMPLETED (January 26, 2026)

**Overview:**
Add basic animation playback to bring the skeleton to life, focusing on idle animations. Using FBX animation files from `/Users/greg/Projects/Assets/AnimPack1` (5 idle animations).

**Completed Implementation:**
- ✅ Created animation system with modular architecture
- ✅ Copied 5 idle FBX files to public/models/animations/
- ✅ Created lib/animationLoader.ts with FBXLoader and bone name prefix stripping
- ✅ Created lib/animationManager.ts with full playback controls
- ✅ Updated Skeleton.tsx to load FBX animations and initialize mixer
- ✅ Added animation controls UI to PropertiesPanel.tsx
- ✅ Fixed bone name mismatch (stripMixamoRigPrefix function)
- ✅ Updated AnimationMixer to work with scene root (not just SkinnedMesh)

**Testing Required:**
- Browser verification of animation playback
- Test all 5 idle animations
- Verify play/pause and speed controls

---

### 2. Bit Parenting
**Priority:** High  
**Estimated Time:** 2-3 hours
**Status:** ✅ COMPLETED (January 26, 2026)

**Overview:**
Ensure that each placed bit is properly parented under the selected bone in the scene hierarchy so they follow bone transforms during animation playback.

**Completed Implementation:**
- ✅ Added boneObjects Map to skeleton.ts to store Three.js Bone references
- ✅ Created setBoneObjects(), getBoneObject(), clearBoneObjects() functions
- ✅ Updated Skeleton.tsx to extract and store bone objects from GLTF
- ✅ Modified TransformableBit.tsx to parent bits directly to bone objects using bone.add()
- ✅ Converted bit positions from world space to local space relative to parent bone
- ✅ Updated transform controls to work with local transforms
- ✅ Bits now follow bone animations automatically through scene hierarchy

**Testing Required:**
- Place bits on bones and verify they follow during animation
- Test transform controls still work correctly with parented bits
- Verify undo/redo works with parented bits

**Files Modified:**
- `lib/skeleton.ts` - Added bone object storage system
- `components/three/Skeleton.tsx` - Extract and store bone objects
- `components/three/TransformableBit.tsx` - Parent bits to bones with local transforms

---

### 3. Remove Import/Export Buttons
**Priority:** Medium  
**Estimated Time:** 30 minutes

**Overview:**
Clean up the UI by removing the import/export JSON functionality buttons from the Navbar.

**Implementation:**
- Edit `components/editor/Navbar.tsx`
- Remove export button and `handleExport()` function
- Remove import button and `handleImport()` function  
- Remove file input ref for import
- Clean up related state variables (`isExporting`, `isImporting`)
- Keep save to collection functionality

**Files to Modify:**
- `components/editor/Navbar.tsx`

**Testing:**
- Verify buttons are removed
- Ensure save functionality still works
- Check that no console errors appear

---

## ✅ Completed Recently

### January 24, 2026 Session - macOS Setup & Bit Library Page

**Completed Tasks:**
1. ✅ Fixed macOS development environment (installed Node.js/npm)
2. ✅ Configured Supabase environment variables
3. ✅ Fixed Clerk authentication environment variables
4. ✅ Fixed FormData upload parsing (increased body size limit to 10MB)
5. ✅ Created custom bit library page (`/bits`)
6. ✅ Built BitCard and BitGrid components
7. ✅ Created delete-bit API route with storage cleanup
8. ✅ Added navigation links between pages (editor, avatars, bits)
9. ✅ Added authentication checks for all upload entry points
10. ✅ Completed comprehensive documentation (README.md and .env.example)
11. ✅ Enhanced thumbnail generation (640x480 resolution, tighter framing)
12. ✅ Created test page for catalog thumbnails with Supabase upload
13. ✅ Updated bit catalog with Supabase thumbnail URLs
14. ✅ Improved BitLibrary UI (full-size thumbnails, tooltip names)
15. ✅ Fixed delete-bit API route for Next.js 15+ async params
16. ✅ **Implemented complete Undo/Redo system (Task 11)**
17. ✅ Pushed changes to GitHub (commits: 13c3681, 1da6fc3, c5e75ec, 12a531c, 7bf51b3)

**Files Created:**
- `app/bits/page.tsx` - Custom bit library gallery
- `components/bits/BitCard.tsx` - Individual bit display
- `components/bits/BitGrid.tsx` - Grid layout for bits
- `app/api/delete-bit/[bitId]/route.ts` - Delete endpoint with auth
- `app/test-thumbnails/page.tsx` - Thumbnail generation test page
- `app/api/update-catalog-thumbnails/route.ts` - Catalog thumbnail upload API
- `lib/historyManager.ts` - **Undo/redo history management system**

**Files Updated:**
- `next.config.ts` - Added 10MB body size limit
- `app/api/upload-bit/route.ts` - Added route config (runtime, maxDuration)
- `components/editor/Navbar.tsx` - Added "My Bits" navigation link, **undo/redo buttons**
- `components/editor/BitLibrary.tsx` - Added auth check, improved thumbnail display
- `app/avatars/page.tsx` - Added "My Bits" button
- `app/page.tsx` - Added auth check for drag-drop uploads
- `lib/bitUpload.ts` - Enhanced thumbnail generation (640x480, tighter framing)
- `lib/bitCatalog.ts` - Added Supabase thumbnail URLs for all catalog bits
- `lib/avatarStore.ts` - **Integrated history tracking for all state-changing actions**
- `components/three/Viewport.tsx` - **Added Ctrl/Cmd+Z/Shift+Z keyboard shortcuts**
- `README.md` - Comprehensive setup documentation
- `.env.example` - Complete environment variable documentation
- `.env.local` - Added Clerk and Supabase credentials

**Current State:**
- ✅ Development environment fully configured on macOS
- ✅ Supabase connected and working
- ✅ Clerk authentication integrated (requires keys from user)
- ✅ File uploads working with proper auth guards
- ✅ Custom bits page functional with search, sort, and delete
- ✅ Navigation between all pages working smoothly

---

### 4. Create File Upload System with Model Analysis
**Completed: January 23, 2026**  
**Commit: 04525f1**
**Context:** Supabase storage buckets (user-uploads, thumbnails) exist but no upload UI or model analysis. Need complete flow: browser → API → Supabase with metadata extraction.  

**Estimated Time:** 8-10 hours

**Requirements Summary:**
- Upload flow: Browser → Next.js API route → Supabase Storage
- File validation: .glb only, 10MB max size
- Model analysis: Extract bounding box dimensions, vertex count using Three.js GLTFLoader
- Thumbnail generation: 320x240 JPEG rendered from model
- Metadata collection: Name, description, category dropdown, tags (comma-separated), preferred joint types (multi-select grouped by type)
- UI: Multiple entry points (BitLibrary button, global drag-drop zone, modal dialog)
- Progress feedback: Progress bar + rotating robot-themed status messages
- Post-upload: Success toast, auto-refresh BitLibrary, immediate availability (no approval needed)
- Error handling: File size, duplicate names (auto-append timestamp), upload failures, model parsing errors

**Implementation Steps:**

**Step 1: Create Supabase bits Table (20 mins)**
- Create migration in Supabase Dashboard → Database → SQL Editor
- Schema:
  ```sql
  CREATE TABLE bits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    model_path TEXT NOT NULL,
    thumbnail_path TEXT,
    category TEXT,
    tags TEXT[],
    preferred_joint_types TEXT[],
    bounding_box JSONB,
    vertex_count INTEGER,
    default_material TEXT DEFAULT 'plastic',
    upload_date TIMESTAMPTZ DEFAULT NOW(),
    is_public BOOLEAN DEFAULT FALSE,
    is_approved BOOLEAN DEFAULT TRUE,
    UNIQUE(user_id, name)
  );
  ```
- Add RLS policies:
  ```sql
  ALTER TABLE bits ENABLE ROW LEVEL SECURITY;
  
  CREATE POLICY "Users can view their own bits"
    ON bits FOR SELECT
    USING (auth.uid()::text = user_id OR is_public = true);
  
  CREATE POLICY "Users can insert their own bits"
    ON bits FOR INSERT
    WITH CHECK (auth.uid()::text = user_id);
  
  CREATE POLICY "Users can update their own bits"
    ON bits FOR UPDATE
    USING (auth.uid()::text = user_id);
  
  CREATE POLICY "Users can delete their own bits"
    ON bits FOR DELETE
    USING (auth.uid()::text = user_id);
  ```

**Step 2: Create Upload Library (lib/bitUpload.ts) (2 hours)**
- Export 4 functions:
  1. `validateFile(file: File): { valid: boolean; error?: string }`
     - Check extension === '.glb'
     - Check size <= 10MB (10 * 1024 * 1024 bytes)
     - Return validation result
  
  2. `analyzeModel(fileBuffer: ArrayBuffer): Promise<ModelAnalysis>`
     - Use Three.js GLTFLoader to parse model
     - Calculate bounding box: `new Box3().setFromObject(scene)`
     - Get dimensions: `box.getSize(new Vector3())`
     - Count vertices: Traverse scene, sum all geometry.attributes.position.count
     - Return: `{ boundingBox: { x, y, z }, vertexCount: number }`
  
  3. `generateThumbnail(fileBuffer: ArrayBuffer): Promise<Blob>`
     - Load model with GLTFLoader
     - Create offscreen WebGL renderer (320x240)
     - Position camera to frame model (similar to handleFocus logic)
     - Render single frame
     - Convert canvas to JPEG blob (quality: 0.8)
     - Return blob
  
  4. `uploadToSupabase(file: File, metadata: BitMetadata, userId: string): Promise<UploadResult>`
     - Generate unique model filename: `${userId}/${Date.now()}_${file.name}`
     - Upload model to 'user-uploads' bucket
     - Generate and upload thumbnail to 'thumbnails' bucket
     - Analyze model to get bounding box and vertex count
     - Insert row into bits table with all metadata
     - Return: `{ success: boolean; bitId?: string; error?: string }`

**Step 3: Create API Route (app/api/upload-bit/route.ts) (1.5 hours)**
- POST handler:
  - Get userId from Clerk: `const { userId } = auth()`
  - Validate authentication (return 401 if not authenticated)
  - Parse FormData from request
  - Extract file and metadata fields (name, description, category, tags, preferredJointTypes)
  - Validate file using validateFile()
  - Check for duplicate name in database
    - If exists, append timestamp to name: `${name}_${Date.now()}`
  - Call uploadToSupabase() with all data
  - Return JSON response:
    - Success: `{ success: true, bitId, message }`
    - Error: `{ success: false, error: string }` with appropriate status code

**Step 4: Create Upload Modal UI (components/editor/BitUploadModal.tsx) (3 hours)**
- Props: `{ open: boolean; onClose: () => void; onSuccess: () => void }`
- State:
  - file: File | null
  - uploading: boolean
  - progress: number (0-100)
  - statusMessage: string (rotating robot messages)
  - formData: { name, description, category, tags, preferredJointTypes }
- UI Layout:
  - Drag-and-drop zone (react-dropzone or custom)
    - "Drop .glb file here or click to browse"
    - Show file name when selected
  - Form fields (shown after file selected):
    - Name (text input, required, pre-filled from filename without extension)
    - Description (textarea, optional)
    - Category (dropdown: Head, Torso, Arms, Legs, Hands, Feet, Weapons, Accessories, Other)
      - If "Other" selected, show text input for custom category
    - Tags (text input, placeholder: "sci-fi, armor, weapon (comma-separated)")
    - Preferred Joint Types (multi-select grouped by type):
      - Head: HeadTop, HeadFront, HeadBack, HeadLeft, HeadRight
      - Torso: TorsoTop, TorsoBottom, TorsoFront, TorsoBack, TorsoLeft, TorsoRight
      - Limbs: LeftShoulder, LeftElbow, RightShoulder, RightElbow, LeftHip, LeftKnee, RightHip, RightKnee
      - Hands: LeftWrist, RightWrist
      - Digits: LeftThumb, LeftIndex, LeftMiddle, LeftRing, LeftPinky, RightThumb, RightIndex, RightMiddle, RightRing, RightPinky
      - Feet: LeftAnkle, RightAnkle
  - Progress bar (during upload):
    - Animated 0-100% bar
    - Status message below bar (changes every 500ms):
      ```typescript
      const robotMessages = [
        "⚙️ Scanning servo motors...",
        "🔩 Calibrating joint angles...",
        "🔨 Welding armor plates...",
        "✨ Applying rust-proof coating...",
        "💾 Installing micro-processors...",
        "🔋 Charging power cells...",
        "🎨 Polishing chrome finish...",
        "🤖 Testing hydraulic systems...",
        "🔒 Encrypting AI core...",
        "🚀 Deploying to assembly line..."
      ];
      ```
  - Buttons:
    - Cancel (disabled during upload)
    - Upload (disabled if no file or uploading)
- Upload logic:
  - Create FormData with file + metadata
  - POST to /api/upload-bit
  - Simulate progress animation (0-90% over upload duration, jump to 100% on success)
  - Rotate through robot messages during upload
  - On success:
    - Show success toast
    - Call onSuccess() to refresh BitLibrary
    - Close modal
  - On error:
    - Show error toast with message
    - Allow retry

**Step 5: Add Upload Button to BitLibrary (components/editor/BitLibrary.tsx) (30 mins)**
- Add state: `const [showUploadModal, setShowUploadModal] = useState(false)`
- Add "Upload Bit" button at top of library (above filter controls)
  - Icon: Plus or Upload icon
  - Text: "Upload Custom Bit"
  - onClick: Open upload modal
- Render BitUploadModal component
- Pass onSuccess callback to refresh catalog:
  ```typescript
  const handleUploadSuccess = () => {
    // Refresh bit catalog from Supabase
    loadUserBits();
  };
  ```

**Step 6: Add Global Drag-Drop Zone (app/page.tsx) (1 hour)**
- Wrap entire editor in drag-drop listener
- On file drop anywhere in viewport:
  - Prevent default browser behavior
  - Validate file is .glb
  - Open BitUploadModal with pre-loaded file
- Visual feedback:
  - Show overlay "Drop .glb file to upload" when dragging file over window
  - Highlight drop zone

**Step 7: Update Bit Catalog to Load User Uploads (lib/bitCatalog.ts) (1 hour)**
- Add function: `loadUserBits(userId: string): Promise<Bit[]>`
- Query Supabase bits table for user's bits
- Transform database rows to Bit type:
  ```typescript
  {
    id: row.id,
    name: row.name,
    modelPath: row.model_path, // Full Supabase storage URL
    category: row.category,
    tags: row.tags,
    thumbnailPath: row.thumbnail_path,
    preferredJointTypes: row.preferred_joint_types,
    isCustom: true // Flag to distinguish from built-in bits
  }
  ```
- Merge with built-in bits from bitCatalog
- Update BitLibrary to call loadUserBits() on mount
- Show "Custom" badge on user-uploaded bits in grid

**Testing Checklist:**
- [ ] Upload valid .glb file succeeds
- [ ] Upload >10MB file shows error
- [ ] Upload non-.glb file shows error
- [ ] Duplicate name auto-appends timestamp
- [ ] Progress bar animates during upload
- [ ] Robot status messages rotate
- [ ] Thumbnail generates correctly
- [ ] Model analysis extracts correct dimensions/vertex count
- [ ] Uploaded bit appears in BitLibrary immediately
- [ ] Drag-drop anywhere in editor works
- [ ] Category dropdown and "Other" option work
- [ ] Preferred joint types multi-select works
- [ ] Tags parse correctly (comma-separated)
- [ ] Success toast shows after upload
- [ ] Error toast shows on upload failure

**Files to Create:**
- `lib/bitUpload.ts` (upload library)
- `app/api/upload-bit/route.ts` (API endpoint)
- `components/editor/BitUploadModal.tsx` (upload UI)

**Files to Update:**
- `lib/bitCatalog.ts` (add loadUserBits function)
- `components/editor/BitLibrary.tsx` (add upload button + modal)
- `app/page.tsx` (add global drag-drop listener)

**Dependencies:**
- @supabase/supabase-js (already installed)
- @clerk/nextjs (already installed)
- three (already installed for GLTFLoader)
- react-dropzone (optional, or use native HTML5 drag-drop)

**Backlog (Future Enhancements):**
- Task 28: Batch upload multiple files at once
- Task 29: Auto-convert GLTF to GLB if user uploads GLTF
- Task 30: Admin approval workflow (set is_approved=false, require admin review)

**Reference:** `github/phase1_infra_todo.md` Section 4, User requirements from planning session

**Implementation Summary:**
- ✅ Created Supabase bits table schema with RLS policies (github/supabase_bits_table.sql)
- ✅ Implemented bitUpload.ts with file validation, model analysis, thumbnail generation, and Supabase upload
- ✅ Created /api/upload-bit route with Clerk authentication and duplicate name handling
- ✅ Built BitUploadModal component with drag-drop, form fields, progress tracking, and 10 robot messages
- ✅ Added upload button to BitLibrary with auto-refresh on success
- ✅ Integrated global drag-drop zone in page.tsx for .glb files
- ✅ Extended bitCatalog.ts to load user bits from Supabase

**Manual Steps Required:**
1. Run SQL migration in Supabase Dashboard (github/supabase_bits_table.sql)
2. Test CORS settings if direct browser upload fails (see Task 5)

---

## 🟡 High Priority (Week 1-2)

### ✅ 5. Test and Fix Supabase Storage CORS (If Needed)
**Completed:** January 25, 2026  
**Context:** CORS may be needed for direct browser uploads  
**Status:** ✅ Uploads working fine through API route without CORS issues

---

### ✅ 6. Add Environment Variables Documentation
**Completed:** January 25, 2026  
**Context:** All environment variables documented  

**Completed Work:**
- ✅ `.env.example` already has comprehensive documentation for all services
  - Clerk authentication keys with setup links
  - Supabase database and storage keys with instructions
  - Cloudflare R2 optional storage keys
  - Sentry error monitoring keys
  - Application settings and feature flags
- ✅ README.md updated with:
  - Latest keyboard shortcuts (Undo/Redo, Mirror)
  - Updated features list (65+ Mixamo bones, Undo/Redo, Mirror tool)
  - Step-by-step setup instructions for each service
  - Troubleshooting guide for common issues
- ✅ All services have:
  - Direct links to signup pages
  - Dashboard navigation instructions
  - Clear explanation of what each key does

**Files Updated:**
- `README.md` - Added new keyboard shortcuts and features
- `.env.example` - Already comprehensive (no changes needed)

---

---

## 🟢 Medium Priority (Week 3-4)

### ✅ 11. Add Undo/Redo System
**Completed:** January 24, 2026  
**Context:** Complete undo/redo system for all avatar editing actions

**Implementation Summary:**
- ✅ Created `lib/historyManager.ts` with full history stack management
  - Records state snapshots before/after each action
  - Supports 50 action history (configurable)
  - Deep clones state to prevent reference issues
  - Provides undo/redo with proper stack management
- ✅ Integrated history into `lib/avatarStore.ts`
  - All state-changing actions now record history: placeBit, removeBit, updatePosition, updateRotation, updateScale, updateMaterial
  - Added undo/redo/canUndo/canRedo methods
  - History resets on newAvatar/loadAvatar
- ✅ Added UI buttons to `components/editor/Navbar.tsx`
  - Undo/Redo buttons with disabled states
  - Visual feedback when no actions available
  - Tooltip hints showing keyboard shortcuts
- ✅ Added keyboard shortcuts in `components/three/Viewport.tsx`
  - Ctrl/Cmd+Z for undo
  - Ctrl/Cmd+Shift+Z for redo
  - Platform detection (Mac vs Windows/Linux)
  - Respects input focus (doesn't trigger in text fields)

**Testing:**
- All actions (place, remove, transform, material change) can be undone/redone
- History stack properly clears redo on new action
- Keyboard shortcuts work cross-platform
- UI buttons show correct enabled/disabled state

**Files Created:**
- `lib/historyManager.ts`

**Files Updated:**
- `lib/avatarStore.ts`
- `components/editor/Navbar.tsx`
- `components/three/Viewport.tsx`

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

### 22. Set Up Storage Monitoring Alerts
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

**Status:** ⏸️ BACKLOG (Deferred)

---

### 23. Implement Joint Selection UI Dropdown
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

**Status:** ⏸️ BACKLOG (Deferred)

---

## 📝 Documentation Tasks

### 24. Update Infrastructure Documentation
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

### 25. Create Developer Setup Guide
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

### 26. Create User Documentation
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

### 27. Fix TypeScript Any Types
**Task:**
- Search for `any` types in codebase
- Replace with proper types
- Add missing type definitions
- Run `tsc --noImplicitAny` to find issues

**Priority:** Low (functionality works, but improves type safety)

---

### 28. Add Automated Tests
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

### 29. Implement Proper Error Boundaries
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
| High | 3 | 8-14 hours |
| Medium | 5 | 25-35 hours |
| Low | 13 | 40-60 hours |
| Backlog | 5 | 24-39 hours |
| **Total** | **26** | **~100-150 hours** |

---

## 🎯 Recommended Next Steps

**Immediate (Before Next Coding Session):**
1. Add Clerk API keys to `.env.local` from [Clerk Dashboard](https://dashboard.clerk.com/)
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
2. Restart dev server to apply environment changes

**Next Session Priority:**
1. **Test the new /bits page** - Upload a few test bits, verify thumbnails, test deletion
2. **High Priority Task #9** - Add Compatible Joint Highlighting
   - Only show glow for compatible joints when bit is selected
   - Filter skeleton joint rendering based on selected bit

**Week 1-2 Focus:**
- Complete remaining high priority tasks (compatible joints, performance optimization)
- Test authentication flows thoroughly across all pages

**Week 3-4 Focus:**
- UX improvements (joint selection dropdown, undo/redo)
- Performance testing with large avatars
- Enhanced visual feedback during bit placement

---

*This is a living document. Update as tasks are completed or priorities change.*
