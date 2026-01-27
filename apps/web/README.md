# RoboMill

**Modular Avatar Construction System** - A web-based 3D avatar creation platform using mechanical/industrial components.

## Tech Stack Decision

### React Three Fiber (R3F) ✅ CHOSEN

**Why R3F over Vanilla Three.js?**

- ✅ **Declarative React paradigm** - Components instead of imperative scene management
- ✅ **Better state management** - Integrates naturally with React state and Zustand
- ✅ **Cleaner code** - Less boilerplate, more maintainable
- ✅ **Rich ecosystem** - @react-three/drei provides helpers (OrbitControls, Grid, etc.)
- ✅ **Scene graph alignment** - React component tree = Three.js scene graph
- ✅ **Performance** - Built-in optimizations and reconciliation

**Stack:**
- Next.js 16 (App Router)
- React 19
- TypeScript
- Tailwind CSS
- Three.js + React Three Fiber + Drei
- Zustand (state management)

## Project Structure

```
robomill-app/
├── app/
│   ├── page.tsx          # Main editor page
│   ├── layout.tsx        # Root layout
│   └── globals.css       # Global styles
├── components/
│   ├── editor/           # Editor UI components
│   └── three/            # 3D scene components
├── lib/
│   ├── skeleton.ts       # Skeleton definition
│   ├── bitCatalog.ts     # Bit assets catalog
│   └── materials.ts      # Material presets
└── public/
    ├── models/           # .glb bit files
    └── textures/         # PBR textures
```

## Getting Started

### Prerequisites

- **Node.js** 18.17 or later ([Download](https://nodejs.org/))
- **npm** or **yarn** package manager
- **Git** for version control

### 1. Clone the Repository

```bash
git clone https://github.com/justinrfischer/RoboMill.git
cd RoboMill/RoboMill-app
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up Environment Variables

Copy the example environment file:

```bash
cp .env.example .env.local
```

Edit `.env.local` and configure the following services:

#### Required Services

**Clerk (Authentication)** - [Sign up](https://clerk.com)
1. Create a new application
2. Go to **API Keys** in dashboard
3. Copy **Publishable Key** → `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
4. Copy **Secret Key** → `CLERK_SECRET_KEY`

**Notes for deployments (Vercel)**
- Add the publishable key to your Vercel Project Settings → Environment Variables as `CLERK_PUBLISHABLE_KEY` (set for **Production** and **Preview**). This key is required during build/time for proper prerendering.
- The app includes a build-time guard that will render without `<ClerkProvider>` if the publishable key is missing to prevent prerender/build failures; set the env var to enable full Clerk functionality.

**Supabase (Database + Storage)** - [Sign up](https://supabase.com)
1. Create a new project
2. Go to **Settings** → **API**
3. Copy **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
4. Copy **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Copy **service_role** key → `SUPABASE_SERVICE_ROLE_KEY`
6. Run the database setup:
   - Go to **SQL Editor**
   - Copy contents from `/github/supabase_bits_table.sql`
   - Execute to create tables and RLS policies
7. Set up storage buckets:
   - Go to **Storage**
   - Create bucket: `user-uploads` (private)
   - Create bucket: `thumbnails` (public)

#### Optional Services

**Sentry (Error Monitoring)** - [Sign up](https://sentry.io)
1. Create a Next.js project
2. Copy **DSN** → `NEXT_PUBLIC_SENTRY_DSN`
3. Generate auth token → `SENTRY_AUTH_TOKEN`

**Cloudflare R2 (Scalable Storage)** - Only needed if exceeding Supabase limits
1. Create R2 bucket
2. Generate API token
3. Add credentials to `.env.local`

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 5. Verify Setup

- ✅ Sign in with Clerk (user button in navbar)
- ✅ Upload a test bit (.glb file)
- ✅ Create an avatar
- ✅ Save to collection
- ✅ Check browser console for errors

## Available Scripts

```bash
npm run dev          # Start development server (port 3000)
npm run build        # Build production bundle
npm run start        # Start production server
npm run lint         # Run ESLint
npm run type-check   # Run TypeScript compiler
```

## Project Structure

```
RoboMill-app/
├── app/
│   ├── page.tsx              # Main editor page
│   ├── avatars/page.tsx      # Avatar gallery
│   ├── bits/page.tsx         # Custom bits library
│   ├── layout.tsx            # Root layout with Clerk
│   ├── globals.css           # Global styles
│   └── api/                  # API routes
│       ├── upload-bit/       # Bit upload endpoint
│       ├── delete-bit/       # Bit deletion endpoint
│       └── user-bits/        # User bits query endpoint
├── components/
│   ├── editor/               # Editor UI components
│   │   ├── Navbar.tsx        # Top navigation
│   │   ├── BitLibrary.tsx    # Left sidebar bit catalog
│   │   ├── PropertiesPanel.tsx  # Right sidebar properties
│   │   └── BitUploadModal.tsx   # Upload dialog
│   ├── three/                # 3D scene components
│   │   ├── Viewport.tsx      # Main 3D canvas
│   │   ├── Skeleton.tsx      # Joint system
│   │   ├── TransformableBit.tsx  # Bit with controls
│   │   └── BitModel.tsx      # 3D model loader
│   ├── avatars/              # Avatar gallery components
│   ├── bits/                 # Bits gallery components
│   └── ui/                   # Reusable UI components
├── lib/
│   ├── skeleton.ts           # Skeleton/joint definitions
│   ├── bitCatalog.ts         # Bit catalog + user bits
│   ├── avatarStore.ts        # Zustand state management
│   ├── avatarSerializer.ts   # Save/load logic
│   ├── bitUpload.ts          # Upload utilities
│   ├── materials.ts          # Material presets
│   └── supabase.ts           # Supabase client
├── public/
│   └── models/bits/          # Sample .glb files
├── github/                   # Project documentation
│   ├── phase1_todo.md
│   ├── phase2_todo.md
│   ├── supabase_bits_table.sql
│   └── infrastructure_plan.md
└── .env.local                # Your secrets (gitignored)
```

## Key Features

- **3D Avatar Editor** - Drag, rotate, scale bits on joints
- **Joint System** - 65+ Mixamo skeleton bones (full body rigging)
- **Custom Bit Uploads** - Upload your own .glb models
- **Material System** - 5 PBR materials (plastic, metal, glass, carbon, rubber)
- **Undo/Redo** - Full history tracking for all editing actions (50 actions)
- **Mirror Tool** - Duplicate or move bits across left/right axis
- **Save/Load** - Browser localStorage + auto-save
- **Export/Import** - JSON format for sharing
- **Avatar Gallery** - Browse and manage saved avatars
- **Bit Library** - Manage custom uploaded bits

## Keyboard Shortcuts

### Transform Controls
- **W** - Translate mode
- **E** - Rotate mode
- **R** - Scale mode

### View Controls
- **F** - Focus on selected bit
- **A** - Frame all bits

### Edit Operations
- **Ctrl/Cmd + Z** - Undo last action
- **Ctrl/Cmd + Y** - Redo last undone action
- **Ctrl/Cmd + M** - Mirror bits left/right
- **Delete** - Remove selected bit

### File Operations
- **Ctrl/Cmd + S** - Export avatar JSON

## Troubleshooting

**"Module not found" errors**
```bash
rm -rf node_modules package-lock.json
npm install
```

**TypeScript errors**
```bash
npm run type-check
```

**Supabase connection issues**
- Verify `.env.local` has correct URL and keys
- Check Supabase dashboard for project status
- Ensure RLS policies are configured

**Upload failures**
- Check file size (10MB limit)
- Verify file is .glb format
- Check browser console for CORS errors
- Ensure signed in with Clerk

**3D rendering issues**
- Use Chrome or Edge (best WebGL support)
- Update graphics drivers
- Check browser console for WebGL errors

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for development guidelines.

## License

See [LICENSE](../LICENSE) for details.

---

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
