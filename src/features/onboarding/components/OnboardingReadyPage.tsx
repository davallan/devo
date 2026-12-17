import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { ColorPaletteSwatch } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  COLOR_PALETTE_LABELS,
  usePreferences,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
}

export function OnboardingReadyPage() {
  const navigate = useNavigate()
  const { theme, readingSettings, timerGoalMinutes, setOnboardingCompleted } = usePreferences()

  const enabledTracks = [
    readingSettings.showOt ? 'Old Testament' : null,
    readingSettings.showWisdom ? 'Wisdom' : null,
    readingSettings.showNt ? 'New Testament' : null,
    readingSettings.showSpurgeonDevotional ? 'Devotional' : null,
  ].filter(Boolean) as string[]

  const planSummary = enabledTracks.length > 0 ? enabledTracks.join(' · ') : 'Berean Standard Bible'
  const narratorName = getAudioReaderLabel(readingSettings.audioReader || 'souer')

  return (
    <div className="space-y-6 py-2">
      <header className="space-y-3 text-center">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border bg-card shadow-xs">
          <DevoLogo className="h-10 w-10" />
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs ring-2 ring-background"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.75]" />
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            You’re Ready to Begin
          </h1>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            Your daily rhythm is set. Enjoy a quiet moment each day to read, reflect, and pray.
          </p>
        </div>
      </header>

      <Card>
        <CardContent className="divide-y divide-border px-4 py-1 sm:px-5">
          <div className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="shrink-0 text-muted-foreground">Reading Plan</span>
            <span className="truncate text-right font-medium text-foreground">{planSummary}</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="shrink-0 text-muted-foreground">Daily Goal</span>
            <span className="text-right font-medium tabular-nums text-foreground">
              {timerGoalMinutes} min
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="shrink-0 text-muted-foreground">Appearance</span>
            <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
              <ColorPaletteSwatch themeId={readingSettings.colorTheme} className="h-3.5 w-3.5" />
              <span className="truncate">
                {COLOR_PALETTE_LABELS[readingSettings.colorTheme]} · {THEME_MODE_LABELS[theme]}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="shrink-0 text-muted-foreground">Audio</span>
            <span className="truncate text-right font-medium text-foreground">
              {narratorName} · {readingSettings.audioPlaybackRate}×
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              hapticTap()
              void navigate({ to: '/onboarding/audio', replace: true })
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>

          <Button
            type="button"
            className="flex-1"
            onClick={() => {
              hapticSuccess()
              void setOnboardingCompleted(true)
              void navigate({ to: '/read', replace: true })
            }}
          >
            Start Reading
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          You can adjust any of these preferences anytime in Settings.
        </p>
      </div>
    </div>
  )
}
