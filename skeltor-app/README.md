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

### 1. Install Dependencies

```bash
cd robomill-app
npm install
```

### 2. Set Up Environment Variables

Copy the example environment file and fill in your credentials:

```bash
cp .env.example .env.local
```

Edit `.env.local` and add your API keys:
- **Clerk** (authentication) - [Sign up](https://clerk.com) for 10K free MAU
- **Supabase** (database/storage) - [Sign up](https://supabase.com) for 500MB PostgreSQL + 1GB storage
- **Cloudflare R2** (optional, for scaling) - [Sign up](https://cloudflare.com) for 10GB free storage
- **Sentry** (error monitoring) - [Sign up](https://sentry.io) for 5K free errors/month

See [`.env.example`](.env.example) for all available variables.

### 3. Run Development Server

```bash
npm run dev
```

Open http://localhost:3000

## Development Roadmap

See [Phase 1 plan](../RoboMill%20phase%201.txt) and [GitHub Issues](https://github.com/justinrfischer/RoboMill/issues)

## Architecture Notes

- Client-side only (`'use client'`) for 3D rendering
- OrbitControls for camera navigation
- Grid helper for spatial reference
- PBR lighting (ambient + directional)

---

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
