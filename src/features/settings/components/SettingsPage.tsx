import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { AudioSection } from '@/features/settings/components/AudioSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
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
      <AccountApiSection />

      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-1">
        <Link
          to="/privacy"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Privacy Policy</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to="/terms"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Terms of Use</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to="/copyright"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Copyright &amp; Attribution</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )
}
