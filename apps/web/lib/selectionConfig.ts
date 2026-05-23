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
    resolutionScale: 0.15, // lower = thicker edge
    multisampling: 0,
    patternScale: 1,
    selectionLayer: 10, // Three.js layer used for depth pass — must differ from secondary
    blendFunction: 'SCREEN', // ALPHA=opaque edge only, SCREEN=additive, NORMAL=replaces full screen
  },

  secondary: {
    color: '#5b8fbf',        // muted steel blue, distinct from primary bright blue
    hiddenEdgeColor: '#2a4060',
    edgeStrength: 500,       // visibly weaker than primary (1200) to show hierarchy
    pulseSpeed: 0,
    blur: true,
    kernelSize: 1,
    xRay: true,
    resolutionScale: 0.25,    // slightly thinner than primary (0.15)
    multisampling: 0,
    patternScale: 1,
    selectionLayer: 11,      // Must differ from primary
    blendFunction: 'ALPHA',  // ALPHA gives clean opaque color, SCREEN washes out on bright backgrounds
  },

  outliner: {
    primaryBg: 'bg-blue-500/50 ring-2 ring-blue-400',
    primaryHover: 'hover:bg-blue-500/60',
    secondaryBg: 'bg-blue-700/20',
    secondaryHover: 'hover:bg-blue-700/30',
  },
} as const
