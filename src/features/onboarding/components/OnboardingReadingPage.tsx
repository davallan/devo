import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  ColorPaletteSelector,
  ReadingTypographyControls,
  ThemeSelector,
} from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

export function OnboardingReadingPage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Reading &amp; Appearance</h1>
        <p className="text-sm text-muted-foreground">
          Customize colors, typography, and verse formatting with a live Scripture preview.
        </p>
      </div>

      <Card>
        <CardContent className="divide-y divide-border p-4">
          <div className="space-y-5 pb-5">
            <ThemeSelector />
            <ColorPaletteSelector />
          </div>
          <div className="pt-5">
            <ReadingTypographyControls />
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
            void navigate({ to: '/onboarding/audio' })
          }}
        >
          Continue
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
