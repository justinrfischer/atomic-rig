/**
 * Selection Visual Configuration
 *
 * Colors and outline effect settings for the post-process outline effect
 * (SelectionOutline.tsx) and the sidebar outliner (SceneOutliner.tsx).
 */

export const SELECTION_CONFIG = {
  primary: {
    color: '#3b9eff',
    hiddenEdgeColor: '#1a3d6b',
    edgeStrength: 1200,
    pulseSpeed: 0,
    blur: true,
    kernelSize: 1, // KernelSize: 0=VERY_SMALL … 5=HUGE
    xRay: true,
    width: 256,  // absolute pixels — DPR-independent; lower = thicker edge
    height: 256,
    selectionLayer: 10, // Three.js layer used for depth pass — must differ from secondary
    blendFunction: 'ALPHA', // ALPHA=opaque solid edge; SCREEN=additive (invisible on dark bg)
  },

  secondary: {
    color: '#5b8fbf',        // muted steel blue, distinct from primary bright blue
    hiddenEdgeColor: '#2a4060',
    edgeStrength: 500,       // visibly weaker than primary (1200) to show hierarchy
    pulseSpeed: 0,
    blur: true,
    kernelSize: 1,
    xRay: true,
    width: 384,  // slightly higher res = slightly thinner than primary
    height: 384,
    selectionLayer: 11,      // Must differ from primary
    blendFunction: 'ALPHA',
  },

  outliner: {
    primaryBg: 'bg-blue-500/50 ring-2 ring-blue-400',
    primaryHover: 'hover:bg-blue-500/60',
    secondaryBg: 'bg-blue-700/20',
    secondaryHover: 'hover:bg-blue-700/30',
  },
} as const
