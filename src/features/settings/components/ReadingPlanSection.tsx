import { ReadingTracksSelector } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ReadingPlanSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>
          Everyone follows the same daily schedule. Choose which readings to include.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ReadingTracksSelector />
      </CardContent>
    </Card>
  )
}
