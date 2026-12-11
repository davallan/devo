import { Monitor, Moon, Sun } from 'lucide-react'
import { ButtonGroup, type ButtonGroupOption } from '@/components/ui/button-group'
import { Checkbox } from '@/components/ui/checkbox'
import {
  TIMER_GOAL_OPTIONS,
  usePreferences,
  type ColorTheme,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { READING_PLANS } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const THEME_OPTIONS: ReadonlyArray<ButtonGroupOption<ThemeMode>> = [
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

const GOAL_OPTIONS: ReadonlyArray<ButtonGroupOption<number>> = TIMER_GOAL_OPTIONS.map((mins) => ({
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
    <ButtonGroup
      label="Theme"
      options={THEME_OPTIONS}
      value={theme}
      onChange={setTheme}
      columns={3}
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
      <ButtonGroup
        label="Daily Goal Length"
        options={GOAL_OPTIONS}
        value={timerGoalMinutes}
        onChange={(mins) => void setTimerGoalMinutes(mins)}
        columns={4}
      />
      <p className="text-xs text-muted-foreground">
        {timerGoalMinutes} min total ({perTabMinutes} min each for Read, Reflect, and Pray)
      </p>
    </div>
  )
}
