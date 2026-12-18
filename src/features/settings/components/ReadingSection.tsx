import { ReadingTypographyControls } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'

export function ReadingSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading</CardTitle>
        <CardDescription>
          Scripture passage typography, verse formatting, and offline Bible storage.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="pb-5">
          <ReadingTypographyControls />
        </div>

        <div className="pt-5">
          <OfflineBibleControls />
        </div>
      </CardContent>
    </Card>
  )
}
