import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { READING_PLANS } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function ReadingPlanSection() {
  const { planId, setPlanId } = usePreferences()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>Choose your daily Bible reading plan.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {READING_PLANS.map((plan) => (
          <button
            key={plan.id}
            type="button"
            onClick={() => {
              hapticTap()
              void setPlanId(plan.id)
            }}
            className={cn(
              'w-full rounded-lg border p-3 text-left transition-colors cursor-pointer',
              planId === plan.id
                ? 'border-primary bg-primary/5'
                : 'hover:bg-accent/50',
            )}
          >
            <div className="space-y-0.5">
              <div className="text-sm font-medium">{plan.name}</div>
              <div className="text-xs text-muted-foreground">{plan.description}</div>
            </div>
          </button>
        ))}
      </CardContent>
    </Card>
  )
}
