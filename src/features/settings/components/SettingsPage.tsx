import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { PageHeader } from '@/components/shared/PageHeader'
import { AccountApiSection } from '@/features/settings/components/AccountApiSection'
import { AppearanceSection } from '@/features/settings/components/AppearanceSection'
import { DailyPracticeSection } from '@/features/settings/components/DailyPracticeSection'
import { ReadingPlanSection } from '@/features/settings/components/ReadingPlanSection'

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
    </div>
  )
}
