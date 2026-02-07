# File Structure Reference

## Key Components
- `components/three/TransformableBit.tsx` - 3D bit with transform controls and event listeners
- `components/three/Viewport.tsx` - Main 3D viewport, splat environment, keyboard shortcuts
- `components/three/Skeleton.tsx` - Avatar skeleton with animations
- `components/editor/PropertiesPanelNew.tsx` - Transform property inputs, NumberInput component
- `components/editor/EditorContent.tsx` - Main editor layout and file operations
- `components/editor/Navbar.tsx` - Top navigation with undo/redo buttons

## Key Business Logic
- `lib/avatarStore.ts` - Zustand store (2000+ lines)
  - `placedBits` - Array of BitInstance objects
  - `updateBitPosition/Rotation/Scale` - Direct bit updates
  - `startTransform/endTransform` - History recording
  - `undo/redo` - History playback
  - `selectInstance` - Selection state
  
- `lib/historyManager.ts` - History stack management
  - `recordAction` - Add action to undo stack
  - `undo/redo` - Navigate history
  
- `lib/avatarSerializer.ts` - Save/load functionality
  - `serializeAvatar` - Export to JSON
  - `hydrateStore` - Load from JSON
  
- `lib/animationManager.ts` - Animation playback
  - Play/pause/speed controls
  - Animation mixer management
  
- `lib/skeleton.ts` - Skeleton bone data
  - `getBone` - Get bone by joint ID
  - `getBoneObject` - Get THREE.Bone from scene

## Data Structures
```typescript
interface BitInstance {
  id: string
  bitId: string
  jointId: string
  material: { materialId: string; colors: object }
  transform: {
    position: [number, number, number]
    rotation: [number, number, number]
    scale: [number, number, number]
  }
}

interface Avatar {
  version: number
  bits: BitInstance[]
  metadata: { name: string; created: number }
}
```

## Environment & Config
- `.env.local` - Environment variables
- `next.config.ts` - Next.js configuration
- `tsconfig.json` - TypeScript configuration
- Sentry configuration in `sentry.*.config.ts` files
