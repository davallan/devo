import { useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronRight, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { AudioSection } from '@/features/settings/components/AudioSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
import { ReadingPlanSection } from '@/features/settings/components/ReadingPlanSection'
import { hapticTap } from '@/lib/haptics'

export function SettingsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const [refreshingPwa, setRefreshingPwa] = useState(false)

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/read' })
    }
  }

  const handleResetPwaCache = async () => {
    hapticTap()
    setRefreshingPwa(true)
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registrations.map((reg) => reg.unregister()))
      }
      if ('caches' in window) {
        const cacheNames = await window.caches.keys()
        await Promise.all(cacheNames.map((name) => window.caches.delete(name)))
      }
    } catch (err) {
      console.error('Failed to reset PWA cache:', err)
    } finally {
      window.location.reload()
    }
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
          <CardTitle className="text-base">App Cache</CardTitle>
          <CardDescription>
            Clear cached offline files and reload the latest version of Devo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshingPwa}
            onClick={() => void handleResetPwaCache()}
          >
            {refreshingPwa ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {refreshingPwa ? 'Refreshing…' : 'Reset & Recache App'}
          </Button>
        </CardContent>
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
