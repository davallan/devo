import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronRight, Sparkles } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
import { ReadingPlanSection } from '@/features/settings/components/ReadingPlanSection'
import { hapticTap } from '@/lib/haptics'

export function SettingsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/read' })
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

      <div className="flex justify-center pt-1">
        <Link
          to="/copyright"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span>Copyright &amp; Scripture Attribution</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )
}
