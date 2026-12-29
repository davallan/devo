# Devo UI/UX Design & Engineering Guide

This guide establishes the interaction, layout, and visual standards for **Devo**. Every new screen, component, or refinement should follow these principles to keep the app calm, legible, consistent, and effortless on mobile first and desktop second.

Principles are grounded in **Apple Human Interface Guidelines (HIG)**, **Material Design 3 (M3)**, **WCAG 2.2 (AA/AAA)**, and **Nielsen Norman Group (NN/g)** mobile and reading-interface research.

---

## 1. Core Philosophy

- **Content first, chrome second.** Users open Devo to read Scripture, reflect, and pray—not to manage complex toolbars. Maximize vertical and horizontal space for text and keep secondary controls progressively disclosed (drawers, pickers, Command Palette).
- **Mobile-first ergonomics.** Design for **360px–390px** viewports and single-handed thumb use first, then scale up gracefully to desktop (`sm:` / `md:` / `lg:`).
- **Calm, predictable interactions.** Prefer familiar, reused controls over one-off widgets. Consistent visual language lowers cognitive load so users never feel lost.
- **Minimal UI through smart defaults.** Eliminate explicit "Save" or "Apply" buttons whenever immediate persistence or debounced auto-save is safer and matches the user's mental model.

---

## 2. Touch Targets & Mobile Ergonomics

Following **Apple HIG (44×44 pt)**, **Material Design 3 (48×48 dp)**, and **WCAG 2.2 SC 2.5.5 / 2.5.8**:

- **Minimum interactive target size on mobile (`< sm`):**
  - Primary navigation, form actions, and standalone icon buttons must have a **minimum 44×44 px (`h-11` / `min-h-[44px] min-w-[44px]`)** interactive hit area (or at least `40px` in dense toolbars with generous padding).
  - Compact visual icons (16–20 px) should achieve their touch target through **padding** (or an expanded pseudo-element hit area), not margin—never leave bare `16×16` or `20×20` clickable icons (e.g., unpadded `X` close buttons or `text-xs` links).
- **Minimum spacing between adjacent targets:** Maintain at least **8 px (`gap-2`)** between neighboring interactive controls on mobile to prevent mis-taps.
- **No standalone tiny checkboxes:** Keep `20×20` `<Checkbox>` primitives inside full-row `<label>` containers (`min-h-[44px]`). When a checkbox sits beside another tap target (e.g., a passage row), give it its own generous `44×44` tap wrapper clearly separated from the row action.
- **Thumb-zone placement:** Place frequent mobile controls (primary navigation, Command Palette trigger, close/dismiss controls on full-screen overlays, verse selection drawer) within natural lower-screen thumb reach, respecting `env(safe-area-inset-bottom)` and `env(safe-area-inset-top)`.
- **Prevent iOS Safari auto-zoom on inputs:** Every `<input>` and `<textarea>` on mobile **must render at `16px` (`text-base sm:text-sm`)**—never override mobile inputs down to `text-xs` or `text-sm`.
- **No sticky hover/active flashes on touch:** Scope pointer-hover highlight states to desktop (`sm:` or `@media (hover: hover) and (pointer: fine)`) and suppress unwanted tap highlights on touch lists.

---

## 3. Navigation, Orientation & Gestures

- **Always show where you are and how to switch context.** Users should never have to guess how to move between **Daily Practice (Devo)** and **Bible Reader**, or how to reach **Settings** and study tools. Mode-switching affordances should behave consistently across sibling routes.
- **Never silently change what a control does.** A `<` ("Previous day") button must always step to the previous day; if a calendar jump is offered, keep it on a clearly labeled calendar trigger rather than repurposing the chevron mid-flow.
- **Never rely on hidden gestures alone.** Swipe gestures (card stacks, drawers) are great accelerators, but every swipe-driven action must have a visible, tappable fallback on mobile and keyboard support (`ArrowLeft` / `ArrowRight` / `Escape`) on desktop.
- **Avoid conflicting gesture axes.** Do not attach horizontal swipe-to-dismiss handlers over horizontally scrollable toolbars or selectable text without guarding scroll containers and touch intent.
- **Preserve back-navigation history.** Multi-step flows (such as Onboarding) and standalone forms/tools should support predictable back navigation (`Back` button + browser history) and clean return URLs (`useFormReturnNavigation`).

---

## 4. Reusable Patterns & Component Consolidation

Prefer one battle-tested shared component over bespoke per-page variants:

| Pattern | Standard Component / Convention | Avoid |
|---|---|---|
| **Bible scope filtering** (All / OT / NT / Book) | Shared **`SearchScopePicker`** (compact trigger pill + searchable book/testament modal + current-book shortcut + quick clear `X`) | Duplicating full-width 3-tab OT/NT `SegmentedControl` bars with no book filter, or building separate book picker dialogs |
| **Search & filter inputs** | Shared **`SearchInput`** pattern (`h-10`, leading search icon, `type="search"`, `inputMode="search"`, `enterKeyHint="search"`, `autoComplete="off"`, `autoCorrect="off"`, `spellCheck={false}`, `text-base sm:text-sm`, accessible clear `X` button) | Copy-pasting bespoke input wrappers with inconsistent heights (`h-8`/`h-9`/`h-10`), missing clear buttons, or missing mobile keyboard hints |
| **Mode / view toggles (2–4 mutually exclusive options)** | **`SegmentedControl`** (`src/components/ui/segmented-control.tsx`) | Ad-hoc bordered button rows or unused Radix `Tabs` |
| **Filter chips / tags** | Compact pill (`rounded-full`) with unmistakable selected state (primary tint + border or checkmark), optional count, and easy single-tap clear; horizontal scroll or compact modal picker when >5 options | Wrapping 10+ chips that push content below the fold |
| **Sort toggles** | Consistent button shape and visible current state label on mobile (`Recent` / `Bible order`, `Newest` / `Oldest`) | Hiding the sort label on mobile so users cannot tell which sort is active |
| **Book grids** | Consistent **column-major** 2-col (mobile) / 3-col (`sm:`) layout across Browse, Scope Picker, and Plan Picker | Mixing row-major and column-major grids for the same 66-book list |
| **Tag selection** | Single shared tag picker component supporting search, multi-select, and optional inline creation | Three separate tag picker UIs across Highlights, Edit Tags dialog, and Verse Drawer |

---

## 5. Button Hierarchy, Sizing & Consistency

Follow the **Material Design 3 / Apple HIG rule: "One screen, one primary action."**

### Visual Emphasis Hierarchy
1. **Primary (`variant="default"`):** High-emphasis solid fill (`bg-primary text-primary-foreground`). Reserve for the single most important CTA on a screen or modal (e.g., *Download*, *Add Prayer*, *Continue*). Never give a secondary/experimental option higher visual weight than the primary action in the same card.
2. **Secondary (`variant="outline"` or `variant="secondary"`):** Medium emphasis for supporting actions (*Share*, *Save*, *Edit*, *Sort*).
3. **Tertiary / Utility (`variant="ghost"`):** Low emphasis for chrome actions (*Back*, *Close*, *Shuffle*, toolbar icons).
4. **Destructive:** Never style destructive actions identically to neutral `outline` buttons, and never make a destructive action the primary filled CTA unless inside an explicit confirmation step. Use consistent destructive styling (`border-destructive/35 text-destructive hover:bg-destructive/10` for secondary destructive actions, `variant="destructive"` inside explicit confirmation dialogs).

### Size & Shape Standards
- **Use `<Button>` for interactive actions.** Avoid raw `<button>` elements for standard icon buttons or action buttons; if a custom `<button>` is required (e.g., filter chip or card), always include `cursor-pointer`, `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`, and minimum touch-target sizing.
- **Consistent sizing by role:**
  - **Mobile primary & form actions:** `min-h-[44px]` (`h-11 sm:h-9`) or `size="default"` (`h-10 sm:h-9`). Do not shrink primary mobile form submit buttons down to `size="sm"` (`h-8`).
  - **Header & navigation icon buttons:** `h-10 w-10 sm:h-9 sm:w-9` (avoid `h-6`/`h-7` on mobile).
  - **Corner radii:** Keep button radii uniform (`rounded-lg` for standard buttons & inputs, `rounded-xl` for floating dock / modal surfaces, `rounded-full` strictly for circular audio controls and filter/tag pills).
- **Button group placement:** In horizontal pairs, place the primary action on the trailing (right) side; in stacked mobile groups, place the primary action on top or full-width in thumb reach.

---

## 6. Horizontal Space & Content-First Layout

- **Guard the 360px budget.** Before shipping any horizontal row on mobile, verify total width at `360px` (`336px` inner width after `px-3`):
  - Keep action bars to **≤3 items** or use compact icon + label / overflow menus so labels never collide or wrap awkwardly.
  - Avoid repeating the same title/metadata twice in adjacent containers (e.g., chapter heading in both a nav bar and the card directly below it).
  - Collapse stacked navigation chrome above Scripture/journal content (e.g., compact horizontal pills or 2×2 selectors instead of 4 full-width stacked cards).
- **Signal horizontal overflow.** Any horizontally scrollable toolbar or chip strip with hidden scrollbars must show a visual cue (edge fade gradient or clipped peeking item) so controls are never silently cut off.
- **Avoid orphan grids.** Match grid column counts cleanly to item counts on mobile (e.g., 5 themes work better in a horizontal scroll strip or 5-col compact row than a 3+2 orphan grid).
- **Consistent page padding.** Rely on `AppShell`'s `<main>` spacing rather than adding extra top padding inside individual pages; standalone full-viewport mobile routes (where `AppHeader` is hidden) must add `pt-safe` alongside `pt-4`.

---

## 7. Minimal UI: Auto-Save vs. Explicit Actions

Guided by **NN/g persistence & confirmation research**:

### Persistence Matrix
| Context | Pattern | UX Requirement |
|---|---|---|
| **Preferences & Settings toggles** (theme, font, reading tracks, audio speed) | **Immediate persistence** (no Save button) | Apply visually right away; toast only for bulk/non-obvious actions (e.g., *Sync across devices*, *Reset timers*). |
| **Continuous writing & editing** (Margin Notes, Reflections, editing an existing Prayer) | **Debounced auto-save (~600ms) + flush on close/unmount** | Always show a calm, non-intrusive status indicator (*Saving…* → *Saved* / *Sync error*) so users feel confident without clicking Save. |
| **Creating a brand-new list item** (New Prayer, New Tag) | **Explicit primary submit** (*Add Prayer*, *Create*) | Prevents blank/partial entries from polluting lists; persist an in-progress draft locally so switching apps never loses typed text. |
| **Generated artifacts / history** (e.g., Verse Image *Recents*) | **Implicit recording on completion** (Download/Share) | Keep labels honest: *"Recents"* should auto-populate on use; use *"Saved"* if an explicit Save tap is required. |

### Deletion & Undo Matrix
- **Reversible / lightweight removals** (Bookmarks, Highlights, Recents): Prefer **single-tap delete + prominent `Undo` toast** (higher speed, lower friction) rather than forcing a 1.5s hold on a tiny icon *and* showing Undo.
- **Irreversible or heavy-cost deletions** (Deleting a Reflection, Prayer, Tag applied across verses, Custom Reading Plan, Timers reset, or 30–60 MB Offline/Semantic downloads): Always require **`HoldToDeleteButton`** or a **confirmation dialog**—never execute destructive data loss on a single unguarded tap.

---

## 8. Typography, Spacing & Visual Calm

- **Reading body text:** Default Scripture/journal text should feel generous and effortless (`≥16px` equivalent at base setting, `1.65–1.85` line height, comfortable measure `max-w-2xl` / ~60–72 characters).
- **Consistent heading voice:** Use `font-serif` (`PageHeader`, titles) consistently across all top-level pages—including Onboarding and Auth—for unified brand voice.
- **Curb micro-text:** Avoid `text-[10px]` and `text-[11px]` for body descriptions, interactive chips, or critical metadata. Reserve `text-[11px]` strictly for uppercase section overlines (`tracking-wider`) and secondary numeric counters; keep interactive controls and helper text at **`text-xs` (12px) or `text-sm` (14px)** minimum.
- **Theme contrast across all 5 palettes:** Test contrast in **Parchment (Light/Dark)**, **Sepia (Light/Dark)**, **Sage (Light/Dark)**, **Slate (Light/Dark)**, and **Midnight (AMOLED)**—ensure muted text, borders, active pills, and highlight washes stay clearly legible on every surface.

---

## 9. Loading, Empty, Error & Feedback States

- **Skeletons over spinners for structured content.** Match the shape of incoming content (passage paragraphs, search cards, list rows) with subtle `animate-pulse` skeletons to prevent jarring layout shifts. Reserve `<LoadingSpinner />` for full-screen bootstrapping or indeterminate background tasks.
- **Helpful, uniform empty states.** Every empty view should combine: (1) a calm icon, (2) a concise explanation, and (3) a clear primary/secondary next step CTA.
- **Actionable filtered-empty states.** Whenever search or filters return 0 results, always provide a one-tap **`Clear filters`** button.
- **Visible feedback for every user-triggered mutation.** Never rely on haptics alone (desktop and iOS browsers may not vibrate). Pair mutations with either an unmistakable in-place state change or a brief `useToast()` confirmation (with `Undo` when reversible).

---

## 10. Accessibility & Keyboard Checklist

- **Focus visibility:** Every interactive element must show `focus-visible:ring-2 focus-visible:ring-ring` (never `focus:ring-2` that sticks after mouse/touch taps, and never bare buttons with no focus indicator).
- **Semantic elements:** Use native `<button>` for actions (including inline footnote markers and dismiss triggers) and `<a href>` / `<Link>` for navigation. Never use `type="search"` on non-search form fields (titles, names, URLs) just to suppress password managers—use `type="text"` with `autoComplete="off"` + `data-form-type="other"` / `data-lpignore="true"` instead.
- **Hidden overlays:** Pair `aria-hidden="true"` with `inert` on collapsed popovers/drawers so keyboard focus cannot tab into invisible controls.
- **Custom menus & dialogs:** Support `Escape` (restoring focus to trigger) and arrow-key navigation, or prefer Radix primitives (`Dialog`, `DropdownMenu`, `CommandDialog`).
- **Reduced motion:** Honor `@media (prefers-reduced-motion: reduce)` and `motion-reduce:transition-none` for all custom animations and transitions.

---

## 11. Pre-Ship UI/UX Review Checklist

Before merging any UI change:
- [ ] Tested at **360px mobile** width: no awkward wrapping, clipping, or overlapping sticky bars/toasts.
- [ ] All mobile tap targets are **≥44×44 px** (or ≥40 px in dense toolbars) with **≥8 px** spacing, and all mobile inputs use **≥16 px** font size.
- [ ] Reused existing shared components (`SegmentedControl`, `SearchScopePicker`, `PageHeader`, `BottomDrawer`, `Button`, `HoldToDeleteButton`) rather than introducing bespoke variants.
- [ ] Only **one** primary filled CTA per screen/modal; destructive actions are clearly differentiated and appropriately guarded (Undo or confirmation/hold).
- [ ] No unnecessary Save buttons on immediate/auto-saved settings or editors; feedback is visible on both mobile and desktop.
- [ ] Checked across Light & Dark themes (including Sepia & Midnight), keyboard navigation, and `npx tsc -b && npm run lint`.
