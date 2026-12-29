import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/contexts/preferences-context'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

export function OnboardingReadyPage() {
  const navigate = useNavigate()
  const { setOnboardingCompleted } = usePreferences()

  return (
    <div className="space-y-7 py-2">
      <header className="space-y-4 text-center">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border bg-card shadow-xs">
          <DevoLogo className="h-10 w-10" />
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs ring-2 ring-background"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.75]" />
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            You’re Ready to Begin
          </h1>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            Your daily rhythm is set. Enjoy a quiet moment each day to read, reflect, and pray.
          </p>
        </div>
      </header>

      <figure className="mx-auto max-w-md space-y-3 py-1 text-center">
        <blockquote className="font-reading text-lg leading-relaxed text-foreground sm:text-xl">
          &ldquo;All Scripture is God-breathed and is useful for instruction, for conviction, for
          correction, and for training in righteousness, so that the man of God may be complete,
          fully equipped for every good work.&rdquo;
        </blockquote>
        <figcaption className="text-sm font-medium text-primary">— 2 Timothy 3:16–17</figcaption>
      </figure>

      <div className="flex items-center justify-between gap-3">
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
          size="lg"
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
    </div>
  )
}
