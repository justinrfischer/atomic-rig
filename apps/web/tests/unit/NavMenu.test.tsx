/**
 * Unit tests for NavMenu component
 *
 * Strategy: render the standalone NavMenu component with all dependencies
 * mocked out (next/link, @/components/ui/AutoSaveIndicator), then drive
 * interactions with @testing-library/user-event.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'

// ─── mock next/link ──────────────────────────────────────────────────────────
vi.mock('next/link', () => ({
  default: ({ href, children, onClick, ...rest }: React.ComponentProps<'a'> & { href: string }) =>
    React.createElement('a', { href, onClick, ...rest }, children),
}))

// ─── mock AutoSaveIndicator ──────────────────────────────────────────────────
vi.mock('@/components/ui/AutoSaveIndicator', () => ({
  AutoSaveIndicator: () => React.createElement('div', { 'data-testid': 'auto-save-indicator' }),
}))

// ─── mock ThemeProvider ───────────────────────────────────────────────────────
const mockToggleTheme = vi.fn()
vi.mock('@/components/ui/ThemeProvider', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: mockToggleTheme }),
}))

// ─── import the component under test AFTER mocks ────────────────────────────
import NavMenu, { NavMenuProps } from '@/components/editor/NavMenu'

// ─── default props factory ───────────────────────────────────────────────────
function buildProps(overrides: Partial<NavMenuProps> = {}): NavMenuProps {
  return {
    avatarName: 'My Avatar',
    isDirty: false,
    isSaving: false,
    lastSaveTime: null,
    storageUsage: 0,
    onNew: vi.fn(),
    onSave: vi.fn(),
    isSavingToCollection: false,
    onExportGLB: vi.fn(),
    glbExportEnabled: true,
    onShare: vi.fn(),
    shareDisabled: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    canUndo: true,
    canRedo: false,
    onRename: vi.fn(),
    onShowShortcuts: vi.fn(),
    ...overrides,
  }
}

// ─── helpers ─────────────────────────────────────────────────────────────────
async function openMenu(user: ReturnType<typeof userEvent.setup>, props: NavMenuProps = buildProps()) {
  render(React.createElement(NavMenu, props))
  await user.click(screen.getByTestId('nav-menu-trigger'))
  return screen.getByTestId('nav-menu-dropdown')
}

// ─────────────────────────────────────────────────────────────────────────────
describe('NavMenu', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
  })

  // ── open / close ─────────────────────────────────────────────────────────

  describe('open / close', () => {
    it('dropdown is hidden by default', () => {
      render(React.createElement(NavMenu, buildProps()))
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('opens when the trigger is clicked', async () => {
      render(React.createElement(NavMenu, buildProps()))
      await user.click(screen.getByTestId('nav-menu-trigger'))
      expect(screen.getByTestId('nav-menu-dropdown')).toBeInTheDocument()
    })

    it('closes when the trigger is clicked again', async () => {
      render(React.createElement(NavMenu, buildProps()))
      const trigger = screen.getByTestId('nav-menu-trigger')
      await user.click(trigger)
      await user.click(trigger)
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('closes when Escape is pressed', async () => {
      render(React.createElement(NavMenu, buildProps()))
      await user.click(screen.getByTestId('nav-menu-trigger'))
      await user.keyboard('{Escape}')
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('sets aria-expanded correctly', async () => {
      render(React.createElement(NavMenu, buildProps()))
      const trigger = screen.getByTestId('nav-menu-trigger')
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      await user.click(trigger)
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
    })
  })

  // ── avatar header ─────────────────────────────────────────────────────────

  describe('avatar header', () => {
    it('shows the avatar name', async () => {
      const menu = await openMenu(user, buildProps({ avatarName: 'RoboHero' }))
      expect(within(menu).getByTestId('avatar-name-display')).toHaveTextContent('RoboHero')
    })

    it('does NOT show the unsaved dot when isDirty is false', async () => {
      const menu = await openMenu(user, buildProps({ isDirty: false }))
      expect(within(menu).queryByTestId('unsaved-dot')).toBeNull()
    })

    it('shows the unsaved dot when isDirty is true', async () => {
      const menu = await openMenu(user, buildProps({ isDirty: true }))
      expect(within(menu).getByTestId('unsaved-dot')).toBeInTheDocument()
    })

    it('renders the AutoSaveIndicator', async () => {
      const menu = await openMenu(user)
      expect(within(menu).getByTestId('auto-save-indicator')).toBeInTheDocument()
    })

    it('clicking on the name switches to the rename input', async () => {
      const menu = await openMenu(user)
      await user.click(within(menu).getByTestId('avatar-name-display'))
      expect(within(menu).getByTestId('avatar-name-input')).toBeInTheDocument()
    })

    it('commits rename on Enter and calls onRename', async () => {
      const onRename = vi.fn()
      const menu = await openMenu(user, buildProps({ avatarName: 'Old', onRename }))
      await user.click(within(menu).getByTestId('avatar-name-display'))
      const input = within(menu).getByTestId('avatar-name-input')
      await user.clear(input)
      await user.type(input, 'New Name{Enter}')
      expect(onRename).toHaveBeenCalledWith('New Name')
    })

    it('cancels rename on Escape without calling onRename', async () => {
      const onRename = vi.fn()
      const menu = await openMenu(user, buildProps({ avatarName: 'Old', onRename }))
      await user.click(within(menu).getByTestId('avatar-name-display'))
      const input = within(menu).getByTestId('avatar-name-input')
      await user.clear(input)
      await user.type(input, 'Discard{Escape}')
      expect(onRename).not.toHaveBeenCalled()
    })

    it('does not call onRename if the value is unchanged', async () => {
      const onRename = vi.fn()
      const menu = await openMenu(user, buildProps({ avatarName: 'Same', onRename }))
      await user.click(within(menu).getByTestId('avatar-name-display'))
      // blur without changing value
      await user.keyboard('{Tab}')
      expect(onRename).not.toHaveBeenCalled()
    })
  })

  // ── FILE section ──────────────────────────────────────────────────────────

  describe('File section', () => {
    it('calls onNew and closes the menu', async () => {
      const onNew = vi.fn()
      const menu = await openMenu(user, buildProps({ onNew }))
      await user.click(within(menu).getByTestId('menu-item-new'))
      expect(onNew).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('calls onSave and closes the menu', async () => {
      const onSave = vi.fn()
      const menu = await openMenu(user, buildProps({ onSave }))
      await user.click(within(menu).getByTestId('menu-item-save'))
      expect(onSave).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('disables Save while saving', async () => {
      const menu = await openMenu(user, buildProps({ isSavingToCollection: true }))
      expect(within(menu).getByTestId('menu-item-save')).toBeDisabled()
    })

    it('displays "Saving…" label while saving', async () => {
      const menu = await openMenu(user, buildProps({ isSavingToCollection: true }))
      expect(within(menu).getByTestId('menu-item-save')).toHaveTextContent('Saving…')
    })

    it.skip('calls onShare and closes the menu', async () => {
      const onShare = vi.fn()
      const menu = await openMenu(user, buildProps({ onShare }))
      await user.click(within(menu).getByTestId('menu-item-share'))
      expect(onShare).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it.skip('disables Share when shareDisabled is true', async () => {
      const menu = await openMenu(user, buildProps({ shareDisabled: true }))
      expect(within(menu).getByTestId('menu-item-share')).toBeDisabled()
    })

    it('calls onExportGLB and closes the menu', async () => {
      const onExportGLB = vi.fn()
      const menu = await openMenu(user, buildProps({ onExportGLB }))
      await user.click(within(menu).getByTestId('menu-item-export-glb'))
      expect(onExportGLB).toHaveBeenCalledOnce()
    })

    it('shows PRO badge on Download GLB when export is not enabled', async () => {
      const menu = await openMenu(user, buildProps({ glbExportEnabled: false }))
      expect(within(menu).getByTestId('menu-item-export-glb')).toHaveTextContent('PRO')
    })

    it('does NOT show PRO badge when glbExportEnabled is true', async () => {
      const menu = await openMenu(user, buildProps({ glbExportEnabled: true }))
      expect(within(menu).getByTestId('menu-item-export-glb')).not.toHaveTextContent('PRO')
    })
  })

  // ── EDIT section ──────────────────────────────────────────────────────────

  describe('Edit section', () => {
    it('calls onUndo and closes the menu', async () => {
      const onUndo = vi.fn()
      const menu = await openMenu(user, buildProps({ onUndo, canUndo: true }))
      await user.click(within(menu).getByTestId('menu-item-undo'))
      expect(onUndo).toHaveBeenCalledOnce()
    })

    it('disables Undo when canUndo is false', async () => {
      const menu = await openMenu(user, buildProps({ canUndo: false }))
      expect(within(menu).getByTestId('menu-item-undo')).toBeDisabled()
    })

    it('calls onRedo and closes the menu', async () => {
      const onRedo = vi.fn()
      const menu = await openMenu(user, buildProps({ onRedo, canRedo: true }))
      await user.click(within(menu).getByTestId('menu-item-redo'))
      expect(onRedo).toHaveBeenCalledOnce()
    })

    it('disables Redo when canRedo is false', async () => {
      const menu = await openMenu(user, buildProps({ canRedo: false }))
      expect(within(menu).getByTestId('menu-item-redo')).toBeDisabled()
    })

    it('Rename Avatar button switches to rename input', async () => {
      const menu = await openMenu(user)
      await user.click(within(menu).getByTestId('menu-item-rename'))
      expect(within(menu).getByTestId('avatar-name-input')).toBeInTheDocument()
    })
  })

  // ── VIEW section ──────────────────────────────────────────────────────────

  describe('View section', () => {
    it('renders the Docs link pointing to /docs', async () => {
      const menu = await openMenu(user)
      const docsLink = within(menu).getByTestId('menu-item-docs')
      expect(docsLink).toHaveAttribute('href', '/docs')
    })

    it('calls onShowShortcuts and closes the menu', async () => {
      const onShowShortcuts = vi.fn()
      const menu = await openMenu(user, buildProps({ onShowShortcuts }))
      await user.click(within(menu).getByTestId('menu-item-shortcuts'))
      expect(onShowShortcuts).toHaveBeenCalledOnce()
    })

    it('clicking Dark Mode calls toggleTheme and closes the menu', async () => {
      mockToggleTheme.mockClear()
      const menu = await openMenu(user)
      await user.click(within(menu).getByTestId('menu-item-theme-toggle'))
      expect(mockToggleTheme).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })
  })

  // ── avatar name sync ──────────────────────────────────────────────────────

  describe('avatar name external sync', () => {
    it('re-renders the name display when avatarName prop changes', async () => {
      const { rerender } = render(React.createElement(NavMenu, buildProps({ avatarName: 'Alpha' })))
      await user.click(screen.getByTestId('nav-menu-trigger'))
      expect(screen.getByTestId('avatar-name-display')).toHaveTextContent('Alpha')

      // simulate parent updating the prop
      rerender(React.createElement(NavMenu, buildProps({ avatarName: 'Beta' })))
      expect(screen.getByTestId('avatar-name-display')).toHaveTextContent('Beta')
    })
  })

  // ── GETTING STARTED accordion ─────────────────────────────────────────────

  describe('Getting Started accordion', () => {
    it('renders the Getting Started trigger', async () => {
      const menu = await openMenu(user)
      expect(within(menu).getByTestId('getting-started-trigger')).toBeInTheDocument()
    })

    it('sub-items are hidden before the trigger is clicked', async () => {
      const menu = await openMenu(user)
      expect(within(menu).queryByTestId('menu-item-download-skeleton')).toBeNull()
      expect(within(menu).queryByTestId('menu-item-intro-tour')).toBeNull()
      expect(within(menu).queryByTestId('menu-item-bits-tour')).toBeNull()
      expect(within(menu).queryByTestId('menu-item-collections-tour')).toBeNull()
    })

    it('reveals sub-items when Getting Started is clicked', async () => {
      const menu = await openMenu(user)
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      expect(within(menu).getByTestId('menu-item-download-skeleton')).toBeInTheDocument()
      expect(within(menu).getByTestId('menu-item-intro-tour')).toBeInTheDocument()
      expect(within(menu).getByTestId('menu-item-bits-tour')).toBeInTheDocument()
      expect(within(menu).getByTestId('menu-item-collections-tour')).toBeInTheDocument()
    })

    it('hides sub-items when Getting Started is clicked again', async () => {
      const menu = await openMenu(user)
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      expect(within(menu).queryByTestId('menu-item-download-skeleton')).toBeNull()
    })

    it('calls onDownloadSkeleton and closes the menu', async () => {
      const onDownloadSkeleton = vi.fn()
      const menu = await openMenu(user, buildProps({ onDownloadSkeleton }))
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      await user.click(within(menu).getByTestId('menu-item-download-skeleton'))
      expect(onDownloadSkeleton).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('calls startTour and closes the menu when Intro Tour is clicked', async () => {
      const startTour = vi.fn()
      const menu = await openMenu(user, buildProps({ startTour }))
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      await user.click(within(menu).getByTestId('menu-item-intro-tour'))
      expect(startTour).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('calls startBitsTour and closes the menu', async () => {
      const startBitsTour = vi.fn()
      const menu = await openMenu(user, buildProps({ startBitsTour }))
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      await user.click(within(menu).getByTestId('menu-item-bits-tour'))
      expect(startBitsTour).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('calls startCollectionsTour and closes the menu', async () => {
      const startCollectionsTour = vi.fn()
      const menu = await openMenu(user, buildProps({ startCollectionsTour }))
      await user.click(within(menu).getByTestId('getting-started-trigger'))
      await user.click(within(menu).getByTestId('menu-item-collections-tour'))
      expect(startCollectionsTour).toHaveBeenCalledOnce()
      expect(screen.queryByTestId('nav-menu-dropdown')).toBeNull()
    })

    it('standalone "Take the Tour" item at the bottom is gone', async () => {
      const menu = await openMenu(user)
      expect(within(menu).queryByTestId('menu-item-tour')).toBeNull()
    })
  })
})
