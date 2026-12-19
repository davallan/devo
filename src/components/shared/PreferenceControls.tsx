import { useId, useMemo, useState } from 'react'
import { Calendar, Monitor, Moon, SlidersHorizontal, Sun } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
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
import { CustomReadingPlanDialog } from '@/features/bible/components/CustomReadingPlanDialog'
import {
  buildDailyTracksConfig,
  type CustomReadingPlan,
  formatCustomPlanBooksSummary,
  getCustomPlanStats,
  getDailyReading,
  type ReadingPlanMode,
} from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatReadableDate, parseDateKey } from '@/lib/date'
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

const PLAN_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<ReadingPlanMode>> = [
  { value: 'default', label: '1-Year Plan', icon: Calendar },
  { value: 'custom', label: 'Custom Plan', icon: SlidersHorizontal },
]

const DEFAULT_SCRIPTURE_TRACK_OPTIONS = [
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
] as const

const DEVOTIONAL_TRACK_OPTION = {
  key: 'showSpurgeonDevotional',
  label: 'Spurgeon’s Morning & Evening',
  description: 'Charles Spurgeon’s daily devotional',
} as const

/** Lets the user follow the shared 1-year schedule or configure a custom book reading plan. */
export function ReadingTracksSelector() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const todayKey = useTodayDateKey()
  const [builderOpen, setBuilderOpen] = useState(false)

  const isCustomMode =
    readingSettings.readingPlanMode === 'custom' && readingSettings.customReadingPlan !== null
  const customPlan = readingSettings.customReadingPlan

  const customStats = useMemo(
    () => (customPlan ? getCustomPlanStats(customPlan) : null),
    [customPlan],
  )

  const customTodayPassages = useMemo(() => {
    if (!isCustomMode) return []
    return getDailyReading(parseDateKey(todayKey), buildDailyTracksConfig(readingSettings)).passages
  }, [isCustomMode, readingSettings, todayKey])

  const defaultEnabledCount =
    DEFAULT_SCRIPTURE_TRACK_OPTIONS.filter((opt) => readingSettings[opt.key]).length +
    (readingSettings.showSpurgeonDevotional ? 1 : 0)

  const handlePlanModeChange = (nextMode: ReadingPlanMode) => {
    if (nextMode === 'custom') {
      if (customPlan) {
        void updateReadingSettings({ readingPlanMode: 'custom' })
      } else {
        setBuilderOpen(true)
      }
      return
    }
    void updateReadingSettings({ readingPlanMode: 'default' })
  }

  const handleSaveCustomPlan = (plan: CustomReadingPlan) => {
    void updateReadingSettings({
      readingPlanMode: 'custom',
      customReadingPlan: plan,
    })
  }

  const isDevotionalLastEnabled =
    !isCustomMode && readingSettings.showSpurgeonDevotional && defaultEnabledCount <= 1

  return (
    <div className="space-y-3.5">
      <SegmentedControl
        label="Reading Plan"
        options={PLAN_MODE_OPTIONS}
        value={isCustomMode ? 'custom' : 'default'}
        onChange={handlePlanModeChange}
      />

      {isCustomMode && customPlan && customStats ? (
        <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold leading-snug text-foreground">
                {formatCustomPlanBooksSummary(customStats.books)}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px] font-medium">
                  {customPlan.orderMode === 'parallel' && customStats.books.length > 1
                    ? 'Parallel'
                    : 'Consecutive'}
                </Badge>
                <Badge variant="outline" className="text-[11px] font-normal tabular-nums">
                  {customPlan.orderMode === 'parallel' && customStats.books.length > 1
                    ? `${customPlan.chaptersPerDay} ch/book (${customStats.dailyChapters}/day)`
                    : `${customPlan.chaptersPerDay} ${customPlan.chaptersPerDay === 1 ? 'chapter' : 'chapters'}/day`}
                </Badge>
                <Badge variant="outline" className="text-[11px] font-normal tabular-nums">
                  {customPlan.orderMode === 'parallel' && customStats.books.length > 1
                    ? `Up to ${customStats.totalDays} days`
                    : `${customStats.totalDays} ${customStats.totalDays === 1 ? 'day' : 'days'}`}
                </Badge>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => {
                hapticTap()
                setBuilderOpen(true)
              }}
            >
              Edit Plan
            </Button>
          </div>

          <div className="space-y-0.5 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
            {customTodayPassages.length > 0 && (
              <p className="truncate">
                Today:{' '}
                <span className="font-medium text-foreground">
                  {customTodayPassages
                    .slice(0, 3)
                    .map((p) => p.reference)
                    .join(' · ')}
                  {customTodayPassages.length > 3
                    ? ` + ${customTodayPassages.length - 3} more`
                    : ''}
                </span>
              </p>
            )}
            <p>
              {customPlan.startDate > todayKey ? 'Starts' : 'Started'}{' '}
              {formatReadableDate(parseDateKey(customPlan.startDate))}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {DEFAULT_SCRIPTURE_TRACK_OPTIONS.map((track) => {
            const checked = readingSettings[track.key]
            const isLastEnabled = checked && defaultEnabledCount <= 1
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
      )}

      <div className="space-y-2">
        <span className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Optional Devotional
        </span>
        <label
          className={cn(
            'flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors',
            isDevotionalLastEnabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-accent/30',
            readingSettings.showSpurgeonDevotional && 'border-primary/40 bg-primary/5',
          )}
        >
          <div className="space-y-0.5">
            <span className="block text-sm font-medium">{DEVOTIONAL_TRACK_OPTION.label}</span>
            <p className="text-xs text-muted-foreground">{DEVOTIONAL_TRACK_OPTION.description}</p>
          </div>
          <Checkbox
            checked={readingSettings.showSpurgeonDevotional}
            disabled={isDevotionalLastEnabled}
            onCheckedChange={(val) => {
              const nextVal = Boolean(val)
              if (!nextVal && isDevotionalLastEnabled) return
              hapticTap()
              void updateReadingSettings({ showSpurgeonDevotional: nextVal })
            }}
          />
        </label>
      </div>

      <CustomReadingPlanDialog
        open={builderOpen}
        onOpenChange={setBuilderOpen}
        initialPlan={customPlan}
        onSave={handleSaveCustomPlan}
      />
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
                'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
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
  { id: 'mesh', label: 'Lava Lamp', description: 'Soft drifting color waves' },
  { id: 'smoke', label: 'Ambient Halo', description: 'Gentle glowing ring' },
  { id: 'rays', label: 'Sunbeams', description: 'Soft light from above' },
  { id: 'none', label: 'Boring', description: 'Solid background' },
  { id: 'random', label: 'Random', description: 'New animation each visit' },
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
  const groupId = useId()
  const labelId = `${groupId}-label`
  const isDisabled = readingSettings.backgroundEffect === 'none'

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <span id={labelId} className="block text-sm font-medium leading-none">
          Background
        </span>
        <RadioGroup
          aria-labelledby={labelId}
          value={readingSettings.backgroundEffect}
          onValueChange={(nextEffect) => {
            hapticTap()
            void updateReadingSettings({ backgroundEffect: nextEffect as BackgroundEffect })
          }}
        >
          {BACKGROUND_EFFECTS.map(({ id, label, description }) => {
            const itemId = `${groupId}-${id}`
            const selected = readingSettings.backgroundEffect === id
            return (
              <label
                key={id}
                htmlFor={itemId}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                  selected
                    ? 'border-primary/60 bg-primary/10 text-foreground'
                    : 'border-border text-foreground hover:bg-accent/50',
                )}
              >
                <RadioGroupItem id={itemId} value={id} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-tight text-foreground">
                    {label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                    {description}
                  </span>
                </span>
              </label>
            )
          })}
        </RadioGroup>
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
