import { useState } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'
import { DailyGoalSelector } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTimers } from '@/contexts/timers-context'
import { hapticSuccess } from '@/lib/haptics'

export function DailyPracticeSection() {
  const { resetTodayTimers } = useTimers()
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  const handleReset = async () => {
    if (resetting) return
    setResetError(null)
    setResetting(true)
    try {
      await resetTodayTimers()
      hapticSuccess()
    } catch {
      setResetError('Could not reset cloud timers. Please try again.')
    } finally {
      setResetting(false)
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resetting}
            onClick={() => void handleReset()}
          >
            {resetting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            Reset Today’s Timers
          </Button>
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
