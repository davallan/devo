import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { usePreferences } from '@/contexts/preferences-context'
import { READING_PLANS } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function ReadingPlanSection() {
  const { planId, setPlanId, readingSettings, updateReadingSettings } = usePreferences()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>Choose your daily Bible reading plan.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="space-y-2 pb-5">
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
        </div>

        <div className="space-y-2.5 pt-5">
          <span className="block text-sm font-medium leading-none">Daily Bonus Reading</span>
          <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 cursor-pointer">
            <div className="space-y-0.5">
              <span className="block text-sm font-medium">Spurgeon’s Morning &amp; Evening</span>
              <p className="text-xs text-muted-foreground">
                Include Charles Spurgeon’s daily morning and evening devotional
              </p>
            </div>
            <Checkbox
              checked={readingSettings.showSpurgeonDevotional}
              onCheckedChange={(val) => {
                hapticTap()
                void updateReadingSettings({ showSpurgeonDevotional: Boolean(val) })
              }}
            />
          </label>
        </div>
      </CardContent>
    </Card>
  )
}
