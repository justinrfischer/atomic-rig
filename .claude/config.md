# Claude Tasks Configuration

## Project Overview
- **Project:** RoboMill - Avatar customization and animation system
- **Tech Stack:** Next.js 16, React 19.2.3, THREE.js, Zustand, Supabase, TypeScript
- **Target:** Deployed on Vercel

## Key Directories
- `/RoboMill-app/` - Main Next.js application
- `/RoboMill-app/components/` - React components (three/, editor/)
- `/RoboMill-app/lib/` - Business logic and utilities
- `/RoboMill-app/app/` - Next.js app directory
- `/github/` - Documentation and planning

## Critical Context
### Architecture Principles
1. **Scene Graph Export Priority:** All transforms and parenting must work in Three.js scene graph, not runtime hacks
2. **Event-Driven Updates:** Use custom DOM events for imperative transforms instead of reactive useEffect with dependencies
3. **History Recording:** Use queueMicrotask to sync undo/redo events with React renders

### Recent Fixes (Feb 4, 2026)
- ✅ Fixed save/reload transform persistence bug
- ✅ Fixed property panel number inputs (allow multi-digit typing)
- ✅ Fixed undo/redo history recording (added isSelected to TransformControls useEffect dependencies)
- ✅ Changed default splat rotation from Math.PI to 0

## Common Issues & Solutions

### Transform Controls Not Firing Events
- **Cause:** TransformControls useEffect dependencies missing `isSelected`
- **Solution:** Include `isSelected` in dependency array so listeners attach when bit is selected

### Undo/Redo Not Recording History
- **Cause:** Event listeners not attached or history action not being called
- **Solution:** Check startTransform/endTransform flow and verify RecordAction is being called

### NumberInput Truncating Values
- **Cause:** Direct controlled input from state causes typing large numbers to fail
- **Solution:** Use local state with onBlur to update store

## Testing Checklist
- [ ] Save/load persists transforms
- [ ] Property panel updates 3D view immediately
- [ ] Undo/redo works after each transform
- [ ] Splat environment displays correctly
- [ ] Animations play smoothly
