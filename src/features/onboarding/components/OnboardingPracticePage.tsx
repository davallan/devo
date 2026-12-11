import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  ColorPaletteSelector,
  DailyGoalSelector,
  ThemeSelector,
} from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

export function OnboardingPracticePage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Practice &amp; Appearance</h1>
        <p className="text-sm text-muted-foreground">
          Set your total daily goal—divided evenly across Read, Reflect, and Pray—and choose colors that feel comfortable to read.
        </p>
      </div>

      <Card>
        <CardContent className="divide-y divide-border p-4">
          <div className="pb-5">
            <DailyGoalSelector />
          </div>

          <div className="space-y-5 pt-5">
            <ThemeSelector />
            <ColorPaletteSelector />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/plan' })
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
            void navigate({ to: '/onboarding/ready' })
          }}
        >
          Continue
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
