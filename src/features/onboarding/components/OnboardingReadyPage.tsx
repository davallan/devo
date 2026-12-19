import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, Check, Download, Share, Smartphone } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { promptPwaInstall } from '@/lib/pwaInstall'

export function OnboardingReadyPage() {
  const navigate = useNavigate()
  const { setOnboardingCompleted } = usePreferences()
  const { canPromptNative, showIosInstructions, isInstalled, isPrompting } = usePwaInstall()

  const showInstallCard = !isInstalled && (canPromptNative || showIosInstructions)

  const handleInstall = async () => {
    hapticTap()
    const outcome = await promptPwaInstall()
    if (outcome === 'accepted') {
      hapticSuccess()
    }
  }

  return (
    <div className="space-y-8 py-2">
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

      <figure className="mx-auto max-w-md space-y-3 py-2 text-center">
        <blockquote className="font-reading text-lg leading-relaxed text-foreground sm:text-xl">
          &ldquo;All Scripture is God-breathed and is useful for instruction, for conviction, for
          correction, and for training in righteousness, so that the man of God may be complete,
          fully equipped for every good work.&rdquo;
        </blockquote>
        <figcaption className="text-sm font-medium text-primary">— 2 Timothy 3:16–17</figcaption>
      </figure>

      {showInstallCard && (
        <Card className="mx-auto max-w-md border-primary/20 bg-card/90">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium text-foreground">Install Devo</p>
              {canPromptNative ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Add Devo to your home screen for quick daily access.
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Tap{' '}
                  <Share
                    className="mx-0.5 inline h-3.5 w-3.5 align-text-bottom text-primary"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Share</span> then{' '}
                  <span className="font-medium text-foreground">Add to Home Screen</span>.
                </p>
              )}
            </div>
            {canPromptNative && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPrompting}
                onClick={() => void handleInstall()}
                className="shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Install
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex justify-center">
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
