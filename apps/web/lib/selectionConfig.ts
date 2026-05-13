/**
 * Selection Visual Configuration
 *
 * Colors for the post-process outline effect (SelectionOutline.tsx) and
 * the sidebar outliner (SceneOutliner.tsx).
 */

export const SELECTION_CONFIG = {
  primary: {
    color: '#3b9eff',
  },

  secondary: {
    color: '#1e4d8f',
  },

  outliner: {
    primaryBg: 'bg-blue-500/50 ring-2 ring-blue-400',
    primaryHover: 'hover:bg-blue-500/60',
    secondaryBg: 'bg-blue-700/20',
    secondaryHover: 'hover:bg-blue-700/30',
  },
} as const
