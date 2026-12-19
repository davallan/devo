import { ReadingTracksSelector } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ReadingPlanSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>
          Follow the shared 1-year schedule or build a custom reading plan from any books of the Bible.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ReadingTracksSelector />
      </CardContent>
    </Card>
  )
}
