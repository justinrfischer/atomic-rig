# Code Patterns & Examples

## Event-Based Transform Updates Pattern

### Good ✅ - Event-Driven (Correct)
```typescript
// TransformableBit.tsx - Listen for external updates
useEffect(() => {
  const handleExternalUpdate = (event: Event) => {
    if (groupRef.current) {
      const data = (event as CustomEvent).detail
      groupRef.current.position.fromArray(data.position)
      groupRef.current.rotation.fromArray(data.rotation)
      groupRef.current.scale.fromArray(data.scale)
    }
  }
  window.addEventListener('avatarTransformsUpdated', handleExternalUpdate)
  return () => window.removeEventListener('avatarTransformsUpdated', handleExternalUpdate)
}, []) // No dependencies - set once

// Dispatch event with queueMicrotask for timing
undo: () => {
  // ... restore state
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent('avatarTransformsUpdated'))
  })
}
```

### Bad ❌ - Reactive useEffect (Causes Problems)
```typescript
// DON'T DO THIS
useEffect(() => {
  if (groupRef.current) {
    groupRef.current.position.fromArray(instance.transform.position)
  }
}, [instance.transform.position]) // Causes constant updates and stale closures
```

## History Recording Pattern

```typescript
// Start transform - capture before state
startTransform: () => {
  const state = get()
  historyManager.captureBeforeState(state.placedBits)
}

// End transform - record action
endTransform: () => {
  const state = get()
  recordAction(historyManager.getCapturedBeforeState(), state.placedBits)
}

// Undo/Redo with event dispatch
undo: () => {
  // ... undo logic
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent('avatarTransformsUpdated'))
  })
}
```

## NumberInput with Local State Pattern

```typescript
// Avoid direct controlled input from store
const [localValue, setLocalValue] = useState(value.toString())

const handleBlur = () => {
  const parsed = parseFloat(localValue)
  if (!isNaN(parsed)) {
    onBlur(parsed)
  }
  setLocalValue(value.toString()) // Reset to current store value
}

// This allows typing "123" without truncation during input
```

## useEffect Dependencies Best Practices

```typescript
// ✅ Good - Include conditional dependencies
const isSelected = selectedInstanceId === instance.id

useEffect(() => {
  if (!isSelected) return
  // Attach TransformControls listeners
}, [isSelected, instance.id]) // Includes isSelected so it runs when bit selected

// ❌ Bad - Missing critical dependencies
useEffect(() => {
  // Listeners attached even when not selected
}, [instance.id]) // Missing isSelected
```
