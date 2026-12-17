import type { CSSProperties } from 'react'
import { useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Headphones,
  HeartHandshake,
  NotebookPen,
} from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { ColorPaletteSwatch } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  COLOR_PALETTE_LABELS,
  FONT_FAMILY_LABELS,
  usePreferences,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
}

const FONT_SIZE_LABELS: Record<ReadingFontSize, string> = {
  sm: 'Small',
  base: 'Medium',
  lg: 'Large',
}

const LINE_SPACING_LABELS: Record<ReadingLineSpacing, string> = {
  compact: 'Compact',
  normal: 'Normal',
  relaxed: 'Relaxed',
}

const RHYTHM_PILLARS = [
  { label: 'Read', icon: BookOpen },
  { label: 'Reflect', icon: NotebookPen },
  { label: 'Pray', icon: HeartHandshake },
] as const

function staggerDelay(ms: number): CSSProperties {
  return { '--ready-delay': `${ms}ms` } as CSSProperties
}

export function OnboardingReadyPage() {
  const navigate = useNavigate()
  const { theme, readingSettings, timerGoalMinutes, setOnboardingCompleted } = usePreferences()
  const todayKey = useTodayDateKey()

  const { todayLabel, todayItems } = useMemo(() => {
    const todayDate = parseDateKey(todayKey)
    const dailyReading = getDailyReading(todayDate, {
      showOt: readingSettings.showOt,
      showWisdom: readingSettings.showWisdom,
      showNt: readingSettings.showNt,
    })

    const items = dailyReading.passages.map((passage) => ({
      id: passage.id,
      track: passage.label,
      reference: passage.reference,
    }))

    if (readingSettings.showSpurgeonDevotional) {
      items.push({
        id: 'spurgeon',
        track: 'Spurgeon’s Devotional',
        reference: 'Morning & Evening',
      })
    }

    return {
      todayLabel: formatDisplayDate(todayDate),
      todayItems: items,
    }
  }, [
    todayKey,
    readingSettings.showOt,
    readingSettings.showWisdom,
    readingSettings.showNt,
    readingSettings.showSpurgeonDevotional,
  ])

  const perTabMinutes = Math.round(timerGoalMinutes / 3)
  const narratorName = getAudioReaderLabel(readingSettings.audioReader || 'souer')

  const typographyDetails = [
    FONT_FAMILY_LABELS[readingSettings.fontFamily],
    FONT_SIZE_LABELS[readingSettings.fontSize],
    LINE_SPACING_LABELS[readingSettings.lineSpacing],
    readingSettings.redLetters ? 'Red Letters' : null,
    !readingSettings.showVerseNumbers ? 'No Verse #s' : null,
  ].filter(Boolean) as string[]

  const goToStep = (to: '/onboarding/plan' | '/onboarding/reading' | '/onboarding/audio') => {
    hapticTap()
    void navigate({ to, replace: true })
  }

  return (
    <div className="space-y-5 py-1">
      {/* Celebratory Hero */}
      <header className="space-y-2.5 text-center">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center animate-ready-emblem">
          <span
            aria-hidden="true"
            className="ready-emblem-aura pointer-events-none absolute -inset-4 rounded-full"
          />
          <div className="relative flex h-15 w-15 items-center justify-center rounded-2xl border bg-card shadow-sm">
            <DevoLogo className="h-9 w-9" />
            <span
              aria-hidden="true"
              className="animate-ready-seal absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs ring-2 ring-background"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.75]" />
            </span>
          </div>
        </div>

        <div className="space-y-1 animate-ready-item" style={staggerDelay(60)}>
          <h1 className="font-serif text-[1.75rem] font-semibold leading-tight tracking-tight text-foreground">
            You’re Ready to Begin
          </h1>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            Your daily devotional is set for {todayLabel}. Select any section below to adjust it.
          </p>
        </div>
      </header>

      {/* Unified Editorial Summary Card */}
      <section
        aria-labelledby="onboarding-summary-heading"
        className="animate-ready-item"
        style={staggerDelay(120)}
      >
        <h2 id="onboarding-summary-heading" className="sr-only">
          Your setup summary
        </h2>
        <Card className="overflow-hidden border-border/90 bg-card/90 shadow-sm backdrop-blur-xs">
          <div className="divide-y divide-border/75">
            {/* Today's Reading Plan */}
            <div className="group relative px-4 py-3.5 transition-colors hover:bg-accent/35 has-[:active]:bg-accent/50 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Today’s Reading
                </h3>
                <button
                  type="button"
                  onClick={() => goToStep('/onboarding/plan')}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-0.5 rounded-md px-1.5 -mr-1.5 text-xs font-medium text-muted-foreground transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Edit
                  <span className="sr-only"> today’s reading plan</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </button>
              </div>

              <ul className="mt-1.5 space-y-1">
                {todayItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-baseline justify-between gap-4 text-sm"
                  >
                    <span className="text-muted-foreground">{item.track}</span>
                    <span className="font-reading text-right font-medium text-foreground">
                      {item.reference}
                    </span>
                  </li>
                ))}
              </ul>

              <p className="mt-2 text-xs text-muted-foreground">
                Berean Standard Bible (BSB)
              </p>
            </div>

            {/* Daily Rhythm */}
            <div className="group relative px-4 py-3.5 transition-colors hover:bg-accent/35 has-[:active]:bg-accent/50 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Daily Rhythm
                </h3>
                <button
                  type="button"
                  onClick={() => goToStep('/onboarding/plan')}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 -mr-1.5 text-xs font-medium text-muted-foreground transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="tabular-nums text-foreground">{timerGoalMinutes} min</span>
                  <span className="sr-only"> total — edit daily rhythm</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </button>
              </div>

              <div className="mt-2 grid grid-cols-3 divide-x divide-border/75 rounded-lg border border-border/60 bg-muted/40 py-2">
                {RHYTHM_PILLARS.map(({ label, icon: Icon }) => (
                  <div
                    key={label}
                    className="flex flex-col items-center justify-center gap-0.5 px-2 text-center"
                  >
                    <div className="flex items-center gap-1.5 text-foreground">
                      <Icon aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                      <span className="text-xs font-medium">{label}</span>
                    </div>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {perTabMinutes} min
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Reading Style & Appearance */}
            <div className="group relative flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-accent/35 has-[:active]:bg-accent/50 sm:px-5">
              <div
                aria-hidden="true"
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-muted/50 text-foreground',
                  `bible-font-${readingSettings.fontFamily}`,
                )}
              >
                <span className="font-reading text-base font-semibold leading-none">Aa</span>
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Reading &amp; Appearance
                </h3>
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <ColorPaletteSwatch
                    themeId={readingSettings.colorTheme}
                    className="ready-swatch h-3.5 w-3.5"
                  />
                  <span className="truncate">
                    {COLOR_PALETTE_LABELS[readingSettings.colorTheme]} · {THEME_MODE_LABELS[theme]}
                  </span>
                </div>
                <p className="text-xs leading-snug text-muted-foreground">
                  {typographyDetails.join(' · ')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => goToStep('/onboarding/reading')}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 -mr-1.5 text-xs font-medium text-muted-foreground transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Edit
                <span className="sr-only"> reading and appearance</span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                />
              </button>
            </div>

            {/* Passage Audio */}
            <div className="group relative flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-accent/35 has-[:active]:bg-accent/50 sm:px-5">
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <Headphones className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Passage Audio
                </h3>
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">
                    {narratorName}
                  </span>
                  <span className="inline-flex shrink-0 items-center rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-secondary-foreground">
                    {readingSettings.audioPlaybackRate}×
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => goToStep('/onboarding/audio')}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 -mr-1.5 text-xs font-medium text-muted-foreground transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Edit
                <span className="sr-only"> passage audio</span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                />
              </button>
            </div>
          </div>
        </Card>
      </section>

      {/* Primary Action Bar */}
      <div className="space-y-2.5 animate-ready-item" style={staggerDelay(180)}>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => goToStep('/onboarding/audio')}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back
          </Button>

          <Button
            type="button"
            size="lg"
            className="group flex-1 shadow-sm transition-[background-color,box-shadow,transform] active:scale-[0.985] motion-reduce:transition-colors motion-reduce:active:scale-100"
            onClick={() => {
              hapticSuccess()
              void setOnboardingCompleted(true)
              void navigate({ to: '/read', replace: true })
            }}
          >
            Start Reading
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          You can adjust any of these preferences anytime in Settings.
        </p>
      </div>
    </div>
  )
}
