# RoboMill — Phase 1 To Do List

This checklist mirrors `phase1_issues.json`. Use it for quick local tracking alongside GitHub issues.

## Week 0 — Setup & Learning (Pre-Development)

- [x] **A. Development Environment Setup** ✅ COMPLETE
  - [x] Install Node.js (v18+) and npm — ✅ v24.13.0 / npm 11.6.2
  - [x] Install VS Code and extensions (ESLint, Prettier, ES7 React snippets) — ✅ Installed
  - [x] Setup Git — ✅ v2.52.0, configured
  - [x] Create GitHub repository — ✅ https://github.com/justinrfischer/RoboMill
  - [x] GitHub Issues created — ✅ 11 Phase 1 issues (#1-10)
  - [ ] Install Blender for bit creation (optional - will handle when needed for Week 3)

- [x] **B. Web Development Learning Path** ✅ COMPLETE (Practical Learning via Action D)
  - [x] React basics (components, props) — ✅ Applied in `app/page.tsx`
  - [x] Three.js fundamentals — ✅ Scene, camera, geometry, materials, lighting demonstrated
  - [x] Next.js basics — ✅ App Router, file routing, layouts, client components
  - [x] R3F examples — ✅ Working demo with Canvas, OrbitControls, Grid
  - [ ] **Advanced topics (learn as needed during development):**
    - [ ] React hooks (useState, useEffect) - Will add when building interactive UI
    - [ ] glTF model loading - Week 3 for bits
    - [ ] PBR textures and materials - Week 4
    - [ ] Zustand state management - Week 5

- [x] **C. Infrastructure Research & Cost Estimation** ✅ COMPLETE
  - [x] Create cost estimate spreadsheet — ✅ `github/infrastructure_costs.csv`
  - [x] Document free-tier limits & upgrade triggers — ✅ `github/infrastructure_plan.md`
  - [x] Recommended stack: Vercel + Clerk + Supabase + R2 + Cloudflare — ✅ $0/month Phase 1-3
  - [ ] **Infrastructure Setup (Week 1-2):**
    - [ ] Create Vercel account and link GitHub repo
    - [ ] Create Clerk account (or Supabase for auth)
    - [ ] Create Supabase project
    - [ ] Create Cloudflare account
    - [ ] Create Sentry account and add to Next.js app
    - [ ] Add all service credentials to `.env.local`
    - [ ] Set up monitoring alerts (see `monitoring_checklist.md`)

- [x] **D. Three.js + React Architecture Decision (R3F)** ✅ COMPLETE
  - [x] Install R3F and run starter examples — ✅ Working demo at http://localhost:3000
  - [x] Decision documented — ✅ Using React Three Fiber (R3F)
  - [x] Project scaffolded — ✅ Next.js 16 + TypeScript + Tailwind + R3F
  - [x] Project board created — ✅ https://github.com/users/justinrfischer/projects/1
  - [x] Phase 1 issues added to project — ✅ Issues #1-10 added as project items

## Week 1-2 — Project Foundation & Basic Scene

- [x] **E. Project Scaffolding** ✅ COMPLETE
  - [x] Scaffold Next.js + TypeScript + Tailwind — ✅ Done in Action D
  - [x] Install core deps (three, @react-three/fiber, @react-three/drei, zustand, uuid) — ✅ Done
  - [x] Create basic app layout (navbar, sidebar structure) — ✅ Done (Navbar, BitLibrary, Viewport, PropertiesPanel)
  - [x] Set up environment variables and `.env.local` — ✅ Done (.env.example + .env.local created)
  - [ ] Configure Sentry for error monitoring
  - [ ] Deploy initial app to Vercel

- [x] **F. Skeleton System Implementation** ✅ COMPLETE
  - [x] Define Bipedal Skeleton v1 (~25-30 joints) — ✅ 27 joints: head, neck, spine (3), shoulders (2), elbows (2), wrists (2), hands (2), fingers (6), hips (2), knees (2), ankles (2), feet (2)
  - [x] Implement joint utilities — ✅ getAllJoints, getJoint, getChildJoints, getParentJoint, getBoneVector, getJointsByType, getSkeletonHeight
  - [x] Visualize skeleton (joints as spheres, bones as cylinders) — ✅ Skeleton component with toggle control in Viewport
  - [x] Position skeleton with feet at Y=0 — ✅ All joint positions adjusted, camera positioned at [2, 2.5, 2]

- [x] **G. Basic 3D Editor Scene** ✅ COMPLETE
  - [x] R3F `<Canvas>` with camera, OrbitControls, grid — ✅ Canvas configured with optimal camera position, OrbitControls for interaction, Grid helper
  - [x] HDRI environment and lighting — ✅ Environment component with "city" preset, enhanced 3-point lighting setup, environment toggle control

## Week 3-4 — Bit System & Material Foundation

- [x] **H. Create First Foundation Bits (Blender)** ✅ SKIPPED
  - [x] Model and export 8-10 initial bits (.glb) — ✅ Using 9 sample glTF models temporarily (DamagedHelmet, MaterialsVariantsShoe, BoomBox, BarramundiFish, WaterBottle, etc.)
  - [ ] Create PBR textures (1024x1024) and material variants — Deferred until actual bit modeling

- [x] **I. Bit Loading System** ✅ COMPLETE
  - [x] Create bit catalog (`/lib/bitCatalog.ts`) — ✅ Temporary catalog with 9 sample bits assigned to joint types
  - [x] `<BitModel>` component using `useGLTF` — ✅ Created with Suspense support and preload function
  - [ ] Preload/caching and thumbnails — Preload implemented, thumbnails deferred

- [x] **J. Material System** ✅ COMPLETE
  - [x] Define material presets (`/lib/materials.ts`) — ✅ 27 PBR presets including 'default' (metals, painted, weathered, special)
  - [x] MaterialSelector UI and runtime overrides — ✅ Properties panel with material selector, BitModel supports overrides with original material restoration
  - [x] Per-bit material support — ✅ Each loaded bit can have its own material, defaults to 'default' (original)
  - [x] Test material switching — ✅ Test bit toggle in Viewport with material dropdown, full restore to original when 'default' selected

## Week 5-6 — Transform Controls & Bit Placement

- [x] **K. Bit Placement System** ✅ COMPLETE
  - [x] Create Zustand avatar store with BitInstance model and actions — ✅ avatarStore.ts with full state management
  - [x] Add "Temporary" section to BitLibrary UI showing all 9 sample bits — ✅ Integrated with real catalog, search/filter working
  - [x] Implement joint click detection with raycasting in Viewport — ✅ Click joints to place, hover glow effects (blue=hover, orange=selected)
  - [x] Render placed bits parented to joints with position/rotation from joint — ✅ Bits render at joint positions with material overrides
  - [x] Connect PropertiesPanel to store for placed bits list and material updates — ✅ Real-time updates, remove button, material selector
  - [x] Implement transform controls for translate/rotate/scale adjustments on placed bits — ✅ TransformControls with mode switching (W/E/R hotkeys)
  - [x] Transform mode UI controls with keyboard shortcuts — ✅ Top-left panel with translate/rotate/scale buttons
  - [x] OrbitControls disabled during transform dragging — ✅ Camera navigation paused while manipulating bits
  - [x] Transform values saved to avatar state — ✅ Position/rotation/scale persist through save/load
  - [ ] Add UI dropdown for joint selection
  - [ ] Highlight compatible joints based on bit's attachmentType

## Backlog (Performance & Future)

- [ ] **Mesh & Material Combining** (Performance Optimization)
  - [ ] Combine meshes with same material to reduce draw calls
  - [ ] Implement batch rendering for bits with shared materials
  - [ ] Test performance with 20+ bits before implementing
  - Note: Per-bit materials will create many draw calls; this optimization may be needed for production

- [ ] **Three.js Instancing for Multi-Instance Bits**
  - [ ] Use InstancedMesh for bits placed multiple times (e.g., same bit on both feet)
  - [ ] Implement instance management for material overrides per instance
  - [ ] Test performance gains with instancing vs individual meshes

- [ ] **Placement UX Enhancements**
  - [ ] Drag-and-drop from BitLibrary to Viewport
  - [ ] Preview ghost bit at hovered joint during placement mode
  - [ ] Cancel placement with Esc key
  - [ ] Undo/redo system for bit placement actions

- [ ] **Multiple Bits Per Joint**
  - [ ] Support placing multiple bits on the same joint
  - [ ] UI to manage multiple bits at same joint location
  - [ ] Visual stacking or offset system for multiple bits

- [ ] **Bit Scale Calculation System**
  - [ ] Analyze bit dimensions relative to parent joint
  - [ ] Calculate optimal default scale for each bit type
  - [ ] Per-bit scale recommendations based on attachment type
  - [ ] UI to preview and adjust calculated scales

---

Notes:
- Use this file for quick local progress checks; the canonical source is `github/phase1_issues.json` which can be pushed to GitHub as Issues.
- I can convert checked items into GitHub issue updates (comments/close) if you want two-way sync.
