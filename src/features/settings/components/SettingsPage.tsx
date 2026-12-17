import { useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronDown, ChevronRight, Download, Loader2, RefreshCw, Share, Sparkles } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { BackgroundEffectSelector } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { AudioSection } from '@/features/settings/components/AudioSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
import { ReadingPlanSection } from '@/features/settings/components/ReadingPlanSection'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { promptPwaInstall } from '@/lib/pwaInstall'
import { checkForAppUpdate } from '@/lib/pwaUpdate'
import { cn } from '@/lib/utils'

export function SettingsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const updateStatus = useAppUpdateStatus()
  const { canPromptNative, showIosInstructions, isInstalled, isPrompting } = usePwaInstall()
  const refreshingPwa = updateStatus === 'checking' || updateStatus === 'update-ready'
  const [funOpen, setFunOpen] = useState(false)

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/read' })
    }
  }

  const handleCheckForUpdates = () => {
    hapticTap()
    if (refreshingPwa) return
    void checkForAppUpdate()
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Customize reading, daily timers, and sync"
        onBack={handleBack}
        backLabel="Back"
      />

      <ReadingPlanSection />
      <AppearanceSection />
      <AudioSection />
      <DailyPracticeSection />
      <AccountApiSection />

      <Card>
        <CardHeader className="pb-6">
          <CardTitle className="text-base">Onboarding</CardTitle>
          <CardDescription>Preview the first-time setup walkthrough.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              hapticTap()
              void navigate({ to: '/onboarding/welcome' })
            }}
          >
            <Sparkles className="h-4 w-4" />
            Launch Onboarding
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-6">
          <CardTitle className="text-base">App Updates</CardTitle>
          <CardDescription>
            Check for the latest Devo updates in the background without losing your spot.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant={updateStatus === 'update-ready' ? 'default' : 'outline'}
            size="sm"
            disabled={refreshingPwa}
            onClick={handleCheckForUpdates}
          >
            {refreshingPwa ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {updateStatus === 'checking'
              ? 'Checking…'
              : updateStatus === 'update-ready'
                ? 'Updating…'
                : 'Check for Updates'}
          </Button>
          {updateStatus === 'up-to-date' && (
            <span className="text-xs text-muted-foreground">You’re up to date.</span>
          )}
          {updateStatus === 'error' && (
            <span role="alert" className="text-xs text-destructive">
              Could not check for updates.
            </span>
          )}
          {!isInstalled && canPromptNative && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPrompting}
              onClick={() => {
                hapticTap()
                void promptPwaInstall().then((outcome) => {
                  if (outcome === 'accepted') {
                    hapticSuccess()
                  }
                })
              }}
            >
              <Download className="h-4 w-4" />
              Install App
            </Button>
          )}
          {!isInstalled && !canPromptNative && showIosInstructions && (
            <span className="text-xs text-muted-foreground">
              To install on iOS, tap <Share className="mx-0.5 inline h-3.5 w-3.5 align-text-bottom text-primary" aria-hidden="true" /> Share → Add to Home Screen.
            </span>
          )}
        </CardContent>
      </Card>

      <Card>
        <button
          type="button"
          aria-expanded={funOpen}
          aria-controls="just-for-fun-settings"
          onClick={() => {
            hapticTap()
            setFunOpen((prev) => !prev)
          }}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-3 p-5 text-left transition-colors hover:bg-accent/30 sm:p-6',
            funOpen ? 'rounded-t-xl' : 'rounded-xl',
          )}
        >
          <div className="space-y-1.5">
            <CardTitle className="text-base">Just for Fun</CardTitle>
            <CardDescription>Ambient gradient background styles and motion.</CardDescription>
          </div>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
              funOpen && 'rotate-180',
            )}
          />
        </button>

        {funOpen && (
          <CardContent id="just-for-fun-settings" className="border-t pt-5">
            <BackgroundEffectSelector />
          </CardContent>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1">
        <Link
          to="/privacy"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span>Privacy Policy</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to="/terms"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span>Terms of Use</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to="/copyright"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span>Copyright &amp; Attribution</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )
}
