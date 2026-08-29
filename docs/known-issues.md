# Known Issues & Workarounds

## Resolved Issues
- ✅ **Transform Persistence Bug (Feb 4)** - Fixed by removing reactive second useEffect
  - Root cause: useEffect with [instance.transform] dependency ran after state loads
  - Solution: Imperative event-based updates with custom DOM events
  
- ✅ **Undo/Redo Not Recording (Feb 4)** - Fixed by adding isSelected to dependencies
  - Root cause: TransformControls useEffect wasn't running when bit selected
  - Solution: Added `isSelected` to dependency array
  
- ✅ **NumberInput Truncation (Feb 4)** - Fixed with local state pattern
  - Root cause: Direct controlled input from Zustand store
  - Solution: Local state with onBlur for batch updates

## Active Issues
- None currently blocking development

## Performance Considerations
- TransformControls event listeners attach only when isSelected
- queueMicrotask used to batch React updates with DOM events
- Splat cache cleared on unmount to prevent memory leaks

## Browser Compatibility
- Tested on: Chrome, Safari
- Known issues: None
- LocalStorage used for splat settings persistence

## Deployment Notes
- Vercel: Next.js 16.1.6 with Turbopack
- Sentry integration active for error tracking
- Build warnings (non-breaking): Sentry deprecation warnings
