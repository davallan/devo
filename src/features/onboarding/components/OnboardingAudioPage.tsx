import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { AudioPreferenceControls } from '@/components/shared/AudioPreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

export function OnboardingAudioPage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Passage Audio</h1>
        <p className="text-sm text-muted-foreground">
          Pick a narrator and playback speed for daily readings. Tap any option to hear a preview.
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <AudioPreferenceControls />
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/reading' })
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
