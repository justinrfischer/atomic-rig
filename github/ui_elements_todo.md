# UI Elements TODO List

## ✅ Completed
- [x] Properties Panel (Blender-style, collapsible sections)
  - Transform properties with euler angle conversion
  - Material properties with color picker
  - Attachment properties
  - Avatar metadata editing
  - Collapse button in header

- [x] Scene Outliner / Hierarchy Widget
  - [x] Basic structure and component
  - [x] Flat vs Hierarchy mode toggle
  - [x] Search functionality
  - [x] Icon system (bits, bones, avatars)
  - [x] Hide/show toggles (eye icons)
  - [x] Lock/unlock editing
  - [x] Hierarchy mode shows bone parent/child relationships
  - [x] Viewport ↔ Outliner selection sync
  - [x] Context menu (right-click) with Delete, Duplicate, Hide, Lock, Mirror actions
  - [x] Panel collapse button in header

- [x] Animation Controls
  - [x] Bottom panel widget
  - [x] Full width, collapsible (collapsed by default)
  - [x] Play/Pause controls
  - [x] Animation dropdown selector
  - [x] Playback speed slider

- [x] Panel System
  - [x] All panels collapsible to side tabs/icons
  - [x] Left panel (Bit Library) collapses to icon tab
  - [x] Right Outliner panel collapses with ChevronUp
  - [x] Right Properties panel collapses with ChevronDown
  - [x] Smooth CSS transitions

- [x] Layout & Scrolling
  - [x] Individual scroll bars for each panel
  - [x] No page-level scrolling
  - [x] Fixed viewport size

## 🚧 In Progress
- [ ] Testing & Polish
  - [x] Test hierarchy mode bone tree rendering # works
  - [x] Test animation playback controls # works
  - [x] Test viewport-to-outliner selection sync
  - [ ] Test context menu actions 
    - [x] Delete # works
    - [x] Duplicate # works
    - [ ] Hide # moved to backlog
    - [ ] Lock # moved to backlog
    - [ ] Mirror # Position correct but rotation wrong - needs world space mirror then convert to local space of mirrored joint
  - [x] Test panel collapse/expand functionality
  - [x] Test scroll behavior across all panels 
  - [ ] properties panel and outliner ability to vertically resize
  - [ ] move skeleton and enviroment toggles that are over the viewport into the properties panel 
  - [ ] add an option when adding a bit to a joint to scale to fit, if the bit is really large scale it to the parent to child bone length
  - [ ] add better thumbnails, higher quality, objects fill the frame, alpha channel 

## 📋 Planned
- [ ] Context Menu Fixes
  - [ ] Hide/Show toggle - visibility doesn't work correctly
  - [ ] Lock functionality - doesn't prevent editing
  - [x] Mirror - Position works but rotation fails due to different joint orientations
    - Need to: Mirror orientation in world space, then transform to local space of mirrored joint
    - Current issue: Left and right joints have different orientations, simple rotation flip doesn't work

- [ ] Bit Library Improvements
  - [ ] Grid/List view toggle
  - [ ] Category filtering
  - [ ] Favorites system
  - [ ] Custom bit upload improvements

- [ ] Viewport Controls
  - [ ] Camera controls widget
  - [ ] Transform gizmo mode switcher
  - [ ] Grid/snap settings
  - [ ] Viewport shading modes

- [ ] Timeline / Animation Editor
  - [ ] Keyframe timeline
  - [ ] Animation curve editor
  - [ ] Pose library

- [ ] Top Toolbar
  - [ ] Mode switcher (Edit, Pose, etc.)
  - [ ] Quick actions
  - [ ] Undo/Redo indicators

- [ ] Modifiers Panel
  - [ ] Symmetry modifier
  - [ ] Array modifier
  - [ ] Mirror tools

- [ ] Material Editor
  - [ ] Node-based material editor
  - [ ] Texture painting tools
  - [ ] UV mapping tools

## 🔮 Future Considerations
- [ ] Dedicated event system evaluation
- [ ] Performance optimization for large scenes
- [ ] Keyboard shortcut system
- [ ] Custom workspace layouts
- [ ] Plugin/extension system
