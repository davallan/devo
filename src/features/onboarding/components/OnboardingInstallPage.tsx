import { useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
} from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { promptPwaInstall } from '@/lib/pwaInstall'

const INSTALL_HIGHLIGHTS = [
  {
    icon: Smartphone,
    title: 'One-tap access',
    description: 'Open Devo straight from your home screen like a native app.',
  },
  {
    icon: Sparkles,
    title: 'Distraction-free view',
    description: 'Read and pray without browser toolbars getting in the way.',
  },
  {
    icon: WifiOff,
    title: 'Built for offline',
    description: 'Keep your daily reading, reflections, and saved chapters close at hand.',
  },
] as const

export function OnboardingInstallPage() {
  const navigate = useNavigate()
  const { canPromptNative, showIosInstructions, isInstalled, isPrompting } = usePwaInstall()

  const handleInstall = async () => {
    hapticTap()
    const outcome = await promptPwaInstall()
    if (outcome === 'accepted') {
      hapticSuccess()
    }
  }

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Install Devo</h1>
        <p className="text-sm text-muted-foreground">
          Add Devo to your home screen for a fast, quiet, app-like experience.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-5 p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border/80 bg-[#121110] shadow-xs">
              <DevoLogo className="h-7 w-7 text-[#D4A373]" />
            </div>
            <div className="min-w-0">
              <p className="font-serif text-base font-semibold leading-tight text-foreground">
                Devo
              </p>
              <p className="text-xs text-muted-foreground">Daily Word &amp; Prayer</p>
            </div>
          </div>

          <div className="divide-y divide-border border-y py-1">
            {INSTALL_HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
              <div key={title} className="flex items-start gap-3 py-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium leading-tight text-foreground">{title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </div>
            ))}
          </div>

          {isInstalled ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-sm font-medium text-primary">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Devo is installed on this device.</span>
            </div>
          ) : canPromptNative ? (
            <Button
              type="button"
              className="w-full"
              disabled={isPrompting}
              onClick={() => void handleInstall()}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isPrompting ? 'Installing…' : 'Install Devo'}
            </Button>
          ) : showIosInstructions ? (
            <div className="space-y-1.5 rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">How to install on iOS Safari:</p>
              <p>
                1. Tap the{' '}
                <Share
                  className="mx-0.5 inline h-3.5 w-3.5 align-text-bottom text-primary"
                  aria-hidden="true"
                />{' '}
                <span className="font-medium text-foreground">Share</span> button in Safari.
              </p>
              <p>
                2. Scroll down and tap{' '}
                <span className="font-medium text-foreground">Add to Home Screen</span>.
              </p>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              You can install Devo anytime from your browser’s menu using{' '}
              <span className="font-medium text-foreground">Add to Home Screen</span> or{' '}
              <span className="font-medium text-foreground">Install App</span>.
            </p>
          )}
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
          variant={!isInstalled && canPromptNative ? 'ghost' : 'default'}
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/ready', replace: true })
          }}
        >
          {!isInstalled && canPromptNative ? 'Not now' : 'Continue'}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
