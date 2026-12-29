import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Check, ChevronsUpDown, Command } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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

      <Card className="mx-auto max-w-md">
        <CardContent className="space-y-2.5 p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Two quick ways to get around</p>
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="leading-relaxed">
              Tap <span className="font-medium text-foreground">Devo</span> in the top-left corner
              anytime to switch between your daily practice and the full Bible reader.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="leading-relaxed">
              Use the <span className="font-medium text-foreground">Command Palette</span> button
              (or <kbd className="rounded border px-1 py-0.5 text-[10px]">⌘K</kbd>) for Settings,
              Bible search, bookmarks, highlights, and quick theme toggles.
            </p>
          </div>
        </CardContent>
      </Card>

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
