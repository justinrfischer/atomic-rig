/**
 * Selection Visual Configuration
 * 
 * High-level controls for selection appearance in the viewport.
 * Adjust these values to tweak the visual feedback for selected objects.
 * 
 * Uses a stencil buffer technique for clean edge-only outlines:
 * 1. Original mesh writes to stencil (marks where geometry is)
 * 2. Scaled outline mesh only renders where stencil is NOT set
 * 3. Result: crisp outline only at the outside edge of the shape
 */

export const SELECTION_CONFIG = {
  // Primary Selection (the main selected object)
  primary: {
    color: '#3b9eff',        // Bright electric blue
    thickness: 3.5,            // Outline thickness (higher = thicker)
    opacity: 1.0,            // Full opacity for maximum visibility
  },
  
  // Secondary Selection (multi-selected objects)
  secondary: {
    color: '#1e4d8f',        // Dull navy blue
    thickness: 2.0,            // Thinner than primary
    opacity: 0.75,            // More transparent
  },
  
  // Outline rendering
  outlineScale: 0.02,        // How much to scale per thickness unit (0.02 = 2%)
  
  // Outliner (sidebar tree view) colors
  outliner: {
    primaryBg: 'bg-blue-500/50 ring-2 ring-blue-400',
    primaryHover: 'hover:bg-blue-500/60',
    secondaryBg: 'bg-blue-700/20',
    secondaryHover: 'hover:bg-blue-700/30',
  }
} as const
