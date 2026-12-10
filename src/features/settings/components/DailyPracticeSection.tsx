import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TIMER_GOAL_OPTIONS, usePreferences } from '@/contexts/preferences-context'
import { useTimers } from '@/contexts/timers-context'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

const TIMER_LABELS = [
  { id: 'read', label: 'Read' },
  { id: 'pray', label: 'Pray' },
  { id: 'reflect', label: 'Reflect' },
] as const

export function DailyPracticeSection() {
  const { timerGoalMinutes, setTimerGoalMinutes } = usePreferences()
  const { timers, goalSeconds, resetTodayTimers } = useTimers()

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Daily Practice</CardTitle>
        <CardDescription>Configure your daily goal length and track tab timers.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Daily Goal Length</span>
          <div className="grid grid-cols-4 gap-2">
            {TIMER_GOAL_OPTIONS.map((mins) => (
              <Button
                key={mins}
                type="button"
                variant={timerGoalMinutes === mins ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  hapticTap()
                  void setTimerGoalMinutes(mins)
                }}
              >
                {mins} min
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          {TIMER_LABELS.map(({ id, label }) => (
            <div key={id} className="rounded-lg border px-2 py-2.5">
              <p className="text-[11px] text-muted-foreground">{label}</p>
              <p className="text-xs font-medium tabular-nums">
                {formatTimer(timers[id])} / {formatTimer(goalSeconds)}
              </p>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              hapticSuccess()
              void resetTodayTimers()
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Today’s Timers
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
