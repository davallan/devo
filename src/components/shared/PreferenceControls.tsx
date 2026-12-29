import { createElement, useId } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  COLOR_PALETTE_LABELS,
  FONT_FAMILY_LABELS,
  TIMER_GOAL_OPTIONS,
  usePreferences,
  type BackgroundAnimationSpeed,
  type BackgroundEffect,
  type ColorTheme,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { hapticTap, setHapticsEnabled } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const THEME_OPTIONS: ReadonlyArray<SegmentedControlOption<ThemeMode>> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

const COLOR_PALETTES: ReadonlyArray<{
  id: ColorTheme
  label: string
  bg: string
  accent: string
}> = [
  { id: 'parchment', label: COLOR_PALETTE_LABELS.parchment, bg: '#FAF8F5', accent: '#7C5338' },
  { id: 'sepia', label: COLOR_PALETTE_LABELS.sepia, bg: '#F4ECD8', accent: '#6B4423' },
  { id: 'sage', label: COLOR_PALETTE_LABELS.sage, bg: '#F4F7F4', accent: '#3B6248' },
  { id: 'slate', label: COLOR_PALETTE_LABELS.slate, bg: '#F5F7FA', accent: '#36537A' },
  { id: 'midnight', label: COLOR_PALETTE_LABELS.midnight, bg: '#000000', accent: '#9BB5E0' },
  { id: 'random', label: COLOR_PALETTE_LABELS.random, bg: '#FAF8F5', accent: '#7C5338' },
]

/** Renders the two-tone (or four-quadrant for random) circular swatch for a color palette. */
export function ColorPaletteSwatch({
  themeId,
  className,
}: {
  themeId: ColorTheme
  className?: string
}) {
  const palette = COLOR_PALETTES.find((item) => item.id === themeId) ?? COLOR_PALETTES[0]

  return (
    <span
      className={cn(
        'flex h-4 w-4 shrink-0 overflow-hidden rounded-full border border-black/15 dark:border-white/20',
        className,
      )}
      aria-hidden="true"
    >
      {themeId === 'random' ? (
        <span className="grid h-full w-full grid-cols-2 grid-rows-2">
          <span className="bg-[#7C5338]" />
          <span className="bg-[#D3C09B]" />
          <span className="bg-[#3B6248]" />
          <span className="bg-[#36537A]" />
        </span>
      ) : (
        <>
          <span className="h-full w-1/2" style={{ backgroundColor: palette.bg }} />
          <span className="h-full w-1/2" style={{ backgroundColor: palette.accent }} />
        </>
      )}
    </span>
  )
}

const GOAL_OPTIONS: ReadonlyArray<SegmentedControlOption<number>> = TIMER_GOAL_OPTIONS.map((mins) => ({
  value: mins,
  label: `${mins} min`,
}))

const DAILY_TRACK_OPTIONS = [
  {
    key: 'showOt',
    label: 'Old Testament',
    description: 'Genesis through Malachi (1 year)',
  },
  {
    key: 'showWisdom',
    label: 'Psalms & Proverbs',
    description: 'Daily wisdom and prayer (1 year)',
  },
  {
    key: 'showNt',
    label: 'New Testament',
    description: 'Matthew through Revelation (1 year)',
  },
  {
    key: 'showSpurgeonDevotional',
    label: 'Spurgeon’s Morning & Evening',
    description: 'Charles Spurgeon’s daily devotional',
  },
] as const

/** Lets the user choose any combination of OT, Psalms & Proverbs, NT, and Devotional for their daily reading. */
export function ReadingTracksSelector() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const enabledCount =
    DAILY_TRACK_OPTIONS.filter((opt) => readingSettings[opt.key]).length +
    (readingSettings.customReadingPlan ? 1 : 0)

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">Daily Readings</span>
      <div className="space-y-2">
        {DAILY_TRACK_OPTIONS.map((track) => {
          const checked = readingSettings[track.key]
          const isLastEnabled = checked && enabledCount <= 1
          return (
            <label
              key={track.key}
              className={cn(
                'flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                isLastEnabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-accent/30',
                checked && 'border-primary/40 bg-primary/5',
              )}
            >
              <div className="space-y-0.5">
                <span className="block text-sm font-medium">{track.label}</span>
                <p className="text-xs text-muted-foreground">{track.description}</p>
              </div>
              <Checkbox
                checked={checked}
                disabled={isLastEnabled}
                onCheckedChange={(val) => {
                  const nextVal = Boolean(val)
                  if (!nextVal && isLastEnabled) return
                  hapticTap()
                  void updateReadingSettings({ [track.key]: nextVal })
                }}
              />
            </label>
          )
        })}
      </div>
    </div>
  )
}

/** Selects light, dark, or system theme mode. */
export function ThemeSelector() {
  const { theme, setTheme } = usePreferences()

  return (
    <SegmentedControl
      label="Theme"
      options={THEME_OPTIONS}
      value={theme}
      onChange={setTheme}
    />
  )
}

/** Selects the app and reader color palette. */
export function ColorPaletteSelector() {
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">Color Palette</span>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {COLOR_PALETTES.map(({ id, label }) => {
          const selected = readingSettings.colorTheme === id
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                hapticTap()
                void updateReadingSettings({ colorTheme: id })
              }}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'hover:bg-accent/50 text-muted-foreground hover:text-foreground',
              )}
            >
              <ColorPaletteSwatch themeId={id} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const BACKGROUND_EFFECTS: ReadonlyArray<{
  id: BackgroundEffect
  label: string
  description: string
}> = [
  { id: 'mesh', label: 'Drift', description: 'Soft drifting color waves' },
  { id: 'smoke', label: 'Halo', description: 'Gentle glowing ring' },
  { id: 'rays', label: 'Rays', description: 'Soft light from above' },
  { id: 'grain', label: 'Grain', description: 'Soft textured gradient waves' },
  { id: 'warp', label: 'Silk', description: 'Gentle marbled silk folds' },
  { id: 'neuro', label: 'Ripples', description: 'Shimmering light filaments' },
  { id: 'random', label: 'Random', description: 'New animation each visit' },
  { id: 'none', label: 'None', description: 'Solid background' },
]

const BACKGROUND_SPEED_OPTIONS: ReadonlyArray<SegmentedControlOption<BackgroundAnimationSpeed>> = [
  { value: 'off', label: 'Off' },
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

/** Selects the ambient background shader style and animation speed. */
export function BackgroundEffectSelector() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const selectId = useId()
  const isDisabled = readingSettings.backgroundEffect === 'none'
  const selectedEffect =
    BACKGROUND_EFFECTS.find((effect) => effect.id === readingSettings.backgroundEffect) ??
    BACKGROUND_EFFECTS[0]

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label htmlFor={selectId} className="block text-sm font-medium leading-none">
          Background
        </label>
        <select
          id={selectId}
          name="backgroundEffect"
          value={readingSettings.backgroundEffect}
          onChange={(e) => {
            hapticTap()
            void updateReadingSettings({ backgroundEffect: e.target.value as BackgroundEffect })
          }}
          className="devo-select w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <button type="button" className="devo-select-trigger">
            {createElement('selectedcontent')}
          </button>
          {BACKGROUND_EFFECTS.map(({ id, label, description }) => (
            <option key={id} value={id}>
              <span className="devo-select-option-text">
                <span className="devo-select-title">
                  {label}
                  <span className="sr-only"> — </span>
                </span>
                <span className="devo-select-desc">{description}</span>
              </span>
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">{selectedEffect.description}</p>
      </div>

      {!isDisabled && (
        <SegmentedControl
          label="Animation Speed"
          options={BACKGROUND_SPEED_OPTIONS}
          value={readingSettings.backgroundSpeed}
          onChange={(backgroundSpeed) => void updateReadingSettings({ backgroundSpeed })}
        />
      )}
    </div>
  )
}

/** Selects the total daily practice goal length in minutes (divided evenly across Read, Reflect, Pray). */
export function DailyGoalSelector() {
  const { timerGoalMinutes, setTimerGoalMinutes } = usePreferences()
  const perTabMinutes = Math.round(timerGoalMinutes / 3)

  return (
    <div className="space-y-2">
      <SegmentedControl
        label="Daily Goal Length"
        options={GOAL_OPTIONS}
        value={timerGoalMinutes}
        onChange={(mins) => void setTimerGoalMinutes(mins)}
      />
      <p className="text-xs text-muted-foreground">
        {timerGoalMinutes} min total ({perTabMinutes} min each for Read, Reflect, and Pray)
      </p>
    </div>
  )
}

const FONT_FAMILIES: ReadonlyArray<{
  id: ReadingFontFamily
  label: string
  previewFont: string
}> = [
  {
    id: 'serif',
    label: FONT_FAMILY_LABELS.serif,
    previewFont: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
  },
  {
    id: 'modern-serif',
    label: FONT_FAMILY_LABELS['modern-serif'],
    previewFont: '"Literata", "Charter", Cambria, Georgia, serif',
  },
  {
    id: 'editorial-serif',
    label: FONT_FAMILY_LABELS['editorial-serif'],
    previewFont: '"Newsreader", Georgia, serif',
  },
  {
    id: 'sans',
    label: FONT_FAMILY_LABELS.sans,
    previewFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'humanist-sans',
    label: FONT_FAMILY_LABELS['humanist-sans'],
    previewFont: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'dyslexic',
    label: FONT_FAMILY_LABELS.dyslexic,
    previewFont: '"Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'mono',
    label: FONT_FAMILY_LABELS.mono,
    previewFont: 'ui-monospace, "SF Mono", Menlo, monospace',
  },
]

const FONT_SIZES: ReadonlyArray<SegmentedControlOption<ReadingFontSize>> = [
  { value: 'sm', label: 'Small' },
  { value: 'base', label: 'Medium' },
  { value: 'lg', label: 'Large' },
]

const LINE_SPACINGS: ReadonlyArray<SegmentedControlOption<ReadingLineSpacing>> = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'relaxed', label: 'Relaxed' },
]

function TypographyToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string
  description?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
      <div className="space-y-0.5">
        <span className="block text-sm">{label}</span>
        {description && <p className="text-[11px] text-muted-foreground">{description}</p>}
      </div>
      <Checkbox
        checked={checked}
        onCheckedChange={(val) => {
          hapticTap()
          onCheckedChange(Boolean(val))
        }}
      />
    </label>
  )
}

/** Selects reading font, size, spacing, verse numbers, red letters, and footnotes with a live Scripture preview. */
export function ReadingTypographyControls() {
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <span className="block text-sm font-medium leading-none">Reading Font</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FONT_FAMILIES.map(({ id, label, previewFont }) => {
            const selected = readingSettings.fontFamily === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  hapticTap()
                  void updateReadingSettings({ fontFamily: id })
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'border-primary bg-primary/12 font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                )}
              >
                <span
                  className="text-sm font-semibold leading-tight"
                  style={{ fontFamily: previewFont }}
                >
                  Aa
                </span>
                <span className="text-[11px] leading-tight opacity-90">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div
        className={cn(
          'rounded-lg border bg-muted/35 px-3.5 py-3',
          'bible-passage',
          `bible-font-${readingSettings.fontFamily}`,
          `bible-size-${readingSettings.fontSize}`,
          `bible-spacing-${readingSettings.lineSpacing}`,
          !readingSettings.showVerseNumbers && 'bible-hide-verses',
          !readingSettings.showFootnotes && 'bible-hide-footnotes',
          readingSettings.redLetters && 'bible-red-letter',
        )}
      >
        <p className="!mb-0">
          <span className="verse-num">1</span>When Jesus saw the crowds, He went up on the
          mountain and sat down. His disciples came to Him,{' '}
          <span className="verse-num">2</span>and He began to teach them, saying:{' '}
          <span className="verse-num">3</span>
          <span className="words-of-christ">
            “Blessed are the poor in spirit,<sup className="footnote-marker">a</sup> for theirs is
            the kingdom of heaven.”
          </span>
        </p>
      </div>

      <SegmentedControl
        label="Font Size"
        options={FONT_SIZES}
        value={readingSettings.fontSize}
        onChange={(fontSize) => void updateReadingSettings({ fontSize })}
      />

      <SegmentedControl
        label="Line Spacing"
        options={LINE_SPACINGS}
        value={readingSettings.lineSpacing}
        onChange={(lineSpacing) => void updateReadingSettings({ lineSpacing })}
      />

      <div className="space-y-2 pt-1">
        <TypographyToggleRow
          label="Verse Numbers"
          description="Display chapter and verse numbers"
          checked={readingSettings.showVerseNumbers}
          onCheckedChange={(showVerseNumbers) => void updateReadingSettings({ showVerseNumbers })}
        />
        <TypographyToggleRow
          label="Red Letters"
          description="Highlight the words of Christ"
          checked={readingSettings.redLetters}
          onCheckedChange={(redLetters) => void updateReadingSettings({ redLetters })}
        />
        <TypographyToggleRow
          label="Footnotes"
          description="Show footnote markers and notes in the verse drawer"
          checked={readingSettings.showFootnotes}
          onCheckedChange={(showFootnotes) => void updateReadingSettings({ showFootnotes })}
        />
      </div>
    </div>
  )
}

/** Toggles all UI haptic vibration feedback on or off. */
export function HapticFeedbackToggle() {
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
      <div className="space-y-0.5">
        <span className="block text-sm">Haptic Feedback</span>
        <p className="text-[11px] text-muted-foreground">
          Subtle vibration on taps and confirmation events
        </p>
      </div>
      <Checkbox
        checked={readingSettings.hapticsEnabled}
        onCheckedChange={(val) => {
          const hapticsEnabled = Boolean(val)
          setHapticsEnabled(hapticsEnabled)
          if (hapticsEnabled) {
            hapticTap()
          }
          void updateReadingSettings({ hapticsEnabled })
        }}
      />
    </label>
  )
}
