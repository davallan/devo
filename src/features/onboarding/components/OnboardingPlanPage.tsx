import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  DailyDevotionalToggle,
  DailyGoalSelector,
  ReadingPlanSelector,
} from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

export function OnboardingPlanPage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Plan &amp; Daily Rhythm</h1>
        <p className="text-sm text-muted-foreground">
          Choose your Scripture plan, optional devotional, and daily practice goal. You can change these anytime in Settings.
        </p>
      </div>

      <Card>
        <CardContent className="divide-y divide-border p-4">
          <div className="pb-5">
            <ReadingPlanSelector />
          </div>
          <div className="py-5">
            <DailyDevotionalToggle />
          </div>
          <div className="pt-5">
            <DailyGoalSelector />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/welcome' })
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>

        <Button
          type="button"
          className="flex-1 sm:flex-initial"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/reading' })
          }}
        >
          Continue
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
