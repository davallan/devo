import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { AudioSection } from '@/features/settings/components/AudioSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
import { ExperimentalSection } from '@/features/settings/components/ExperimentalSection'
import { OfflineBibleSection } from '@/features/settings/components/OfflineBibleSection'
import { ReadingPlanSection } from '@/features/settings/components/ReadingPlanSection'
import { ReadingSection } from '@/features/settings/components/ReadingSection'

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

      <ReadingSection />
      <ReadingPlanSection />
      <DailyPracticeSection />
      <AudioSection />
      <AppearanceSection />
      <OfflineBibleSection />
      <ExperimentalSection />
      <AccountApiSection />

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
