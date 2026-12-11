import { DailyDevotionalToggle, ReadingPlanSelector } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ReadingPlanSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>Choose your daily Bible reading plan.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="pb-5">
          <ReadingPlanSelector />
        </div>

        <div className="pt-5">
          <DailyDevotionalToggle />
        </div>
      </CardContent>
    </Card>
  )
}
