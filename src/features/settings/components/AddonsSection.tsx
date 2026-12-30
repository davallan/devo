import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'
import { SemanticBibleControls } from '@/features/bible/components/SemanticBibleControls'
import { VerseOfTheDayControls } from '@/features/bible/components/VerseOfTheDayControls'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'

export function AddonsSection() {
  const { isReady } = useOfflineBible()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Add-ons</CardTitle>
        <CardDescription>
          Optional downloads that unlock offline reading, enhanced Bible search, Bible Graph study
          context, and a daily Verse of the Day on this device.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <OfflineBibleControls />
        <div className="border-t pt-5">
          <SemanticBibleControls offlineBibleReady={isReady} />
        </div>
        <div className="border-t pt-5">
          <VerseOfTheDayControls offlineBibleReady={isReady} />
        </div>
        <div className="border-t pt-5">
          <BibleGraphControls />
        </div>
      </CardContent>
    </Card>
  )
}
