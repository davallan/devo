import { ReadingTypographyControls } from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ReadingSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading</CardTitle>
        <CardDescription>
          Scripture passage typography, verse numbers, red letters, and footnotes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ReadingTypographyControls />
      </CardContent>
    </Card>
  )
}
