import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { type ReadingFontFamily, usePreferences } from '@/contexts/preferences-context'
import { READING_PLANS } from '@/features/bible/data/readingPlan'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

const FONT_LABELS: Record<ReadingFontFamily, string> = {
  serif: 'Classic Serif',
  'modern-serif': 'Modern Serif',
  'editorial-serif': 'Newsreader',
  sans: 'Clean Sans',
  'humanist-sans': 'Source Sans',
  dyslexic: 'Lexend (Dyslexic)',
  mono: 'Monospace',
}

export function OnboardingReadyPage() {
  const navigate = useNavigate()
  const { planId, readingSettings, timerGoalMinutes, setOnboardingCompleted } = usePreferences()

  const selectedPlan = READING_PLANS.find((plan) => plan.id === planId) ?? READING_PLANS[0]
  const narratorName = getAudioReaderLabel(readingSettings.audioReader || 'souer')

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5" />
          <span className="text-xs font-medium uppercase tracking-wider">All Set</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">You’re Ready to Begin</h1>
        <p className="text-sm text-muted-foreground">
          Your preferences are saved. You can adjust any of these later in Settings.
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Translation</span>
              <span className="font-medium">Berean Standard Bible (BSB)</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Reading Plan</span>
              <span className="font-medium">{selectedPlan.name}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Devotional</span>
              <span className="font-medium">
                {readingSettings.showSpurgeonDevotional ? 'Morning & Evening' : 'Off'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Daily Goal</span>
              <span className="font-medium">
                {timerGoalMinutes} min ({Math.round(timerGoalMinutes / 3)} min each)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Appearance</span>
              <span className="font-medium capitalize">
                {readingSettings.colorTheme} · {FONT_LABELS[readingSettings.fontFamily]}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Audio</span>
              <span className="font-medium">
                {narratorName} · {readingSettings.audioPlaybackRate}×
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/audio' })
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>

        <Button
          type="button"
          className="flex-1 sm:flex-initial"
          onClick={() => {
            hapticSuccess()
            void setOnboardingCompleted(true)
            void navigate({ to: '/read', replace: true })
          }}
        >
          Start Reading
        </Button>
      </div>
    </div>
  )
}
