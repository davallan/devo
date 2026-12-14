import { Monitor, Moon, Sun } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  TIMER_GOAL_OPTIONS,
  usePreferences,
  type ColorTheme,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { READING_PLANS } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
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
  { id: 'parchment', label: 'Parchment', bg: '#FAF8F5', accent: '#7C5338' },
  { id: 'sepia', label: 'Sepia', bg: '#F4ECD8', accent: '#6B4423' },
  { id: 'sage', label: 'Sage', bg: '#F4F7F4', accent: '#3B6248' },
  { id: 'slate', label: 'Slate', bg: '#F5F7FA', accent: '#36537A' },
  { id: 'midnight', label: 'Midnight', bg: '#000000', accent: '#9BB5E0' },
]

const GOAL_OPTIONS: ReadonlyArray<SegmentedControlOption<number>> = TIMER_GOAL_OPTIONS.map((mins) => ({
  value: mins,
  label: `${mins} min`,
}))

/** Lets the user choose between available Bible reading plans. */
export function ReadingPlanSelector() {
  const { planId, setPlanId } = usePreferences()

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">Scripture Reading</span>
      <div className="space-y-2">
        {READING_PLANS.map((plan) => (
          <button
            key={plan.id}
            type="button"
            onClick={() => {
              hapticTap()
              void setPlanId(plan.id)
            }}
            className={cn(
              'w-full rounded-lg border p-3 text-left transition-colors cursor-pointer',
              planId === plan.id ? 'border-primary bg-primary/5' : 'hover:bg-accent/50',
            )}
          >
            <div className="space-y-0.5">
              <div className="text-sm font-medium">{plan.name}</div>
              <div className="text-xs text-muted-foreground">{plan.description}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Toggles inclusion of Spurgeon's Morning & Evening devotional in daily reading. */
export function DailyDevotionalToggle() {
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">Devotional</span>
      <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 cursor-pointer">
        <div className="space-y-0.5">
          <span className="block text-sm font-medium">Spurgeon’s Morning &amp; Evening</span>
          <p className="text-xs text-muted-foreground">
            Include Charles Spurgeon’s daily morning and evening devotional
          </p>
        </div>
        <Checkbox
          checked={readingSettings.showSpurgeonDevotional}
          onCheckedChange={(val) => {
            hapticTap()
            void updateReadingSettings({ showSpurgeonDevotional: Boolean(val) })
          }}
        />
      </label>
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
        {COLOR_PALETTES.map(({ id, label, bg, accent }) => {
          const selected = readingSettings.colorTheme === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticTap()
                void updateReadingSettings({ colorTheme: id })
              }}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                selected
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'hover:bg-accent/50 text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                className="flex h-4 w-4 shrink-0 overflow-hidden rounded-full border border-black/15"
                aria-hidden="true"
              >
                <span className="h-full w-1/2" style={{ backgroundColor: bg }} />
                <span className="h-full w-1/2" style={{ backgroundColor: accent }} />
              </span>
              <span>{label}</span>
            </button>
          )
        })}
      </div>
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
    label: 'Classic Serif',
    previewFont: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
  },
  {
    id: 'modern-serif',
    label: 'Modern Serif',
    previewFont: '"Literata", "Charter", Cambria, Georgia, serif',
  },
  {
    id: 'editorial-serif',
    label: 'Newsreader',
    previewFont: '"Newsreader", Georgia, serif',
  },
  {
    id: 'sans',
    label: 'Clean Sans',
    previewFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'humanist-sans',
    label: 'Source Sans',
    previewFont: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'dyslexic',
    label: 'Lexend (Dyslexic)',
    previewFont: '"Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'mono',
    label: 'Monospace',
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

/** Selects reading font, size, spacing, verse numbers, and red letters with a live Scripture preview. */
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
                onClick={() => {
                  hapticTap()
                  void updateReadingSettings({ fontFamily: id })
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 text-center transition-colors',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-accent/50',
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
          readingSettings.redLetters && 'bible-red-letter',
        )}
      >
        <p className="!mb-0">
          <span className="verse-num">1</span>When Jesus saw the crowds, He went up on the
          mountain and sat down. His disciples came to Him,{' '}
          <span className="verse-num">2</span>and He began to teach them, saying:{' '}
          <span className="verse-num">3</span>
          <span className="words-of-christ">
            “Blessed are the poor in spirit, for theirs is the kingdom of heaven.”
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
      </div>
    </div>
  )
}
