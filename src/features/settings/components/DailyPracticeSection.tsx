import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { DailyGoalSelector } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTimers } from '@/contexts/timers-context'
import { useToast } from '@/contexts/toast-context'

export function DailyPracticeSection() {
  const { resetTodayTimers } = useTimers()
  const { showToast } = useToast()
  const [resetError, setResetError] = useState<string | null>(null)

  const handleReset = async () => {
    setResetError(null)
    try {
      await resetTodayTimers()
      showToast({ message: "Today's timers reset" })
    } catch {
      setResetError('Could not reset cloud timers. Please try again.')
    }
  }

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Daily Practice</CardTitle>
        <CardDescription>
          Configure your daily goal length and manage today’s tab timers. Both sync across your devices.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <DailyGoalSelector />

        <div className="flex flex-col items-end gap-1.5">
          <HoldToDeleteButton
            durationMs={1500}
            label="Reset Today’s Timers"
            holdingLabel="Hold to reset timers"
            deletingLabel="Resetting…"
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            ariaLabel="Hold to reset today's timers"
            onConfirm={handleReset}
          />
          {resetError && (
            <p role="alert" className="text-xs text-destructive">
              {resetError}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
