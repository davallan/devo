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
          Optional on-device downloads for offline reading, meaning search, Verse of the Day, and
          Bible Graph context.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="pb-4">
          <OfflineBibleControls />
        </div>
        <div className="py-4">
          <SemanticBibleControls offlineBibleReady={isReady} />
        </div>
        <div className="py-4">
          <VerseOfTheDayControls offlineBibleReady={isReady} />
        </div>
        <div className="pt-4">
          <BibleGraphControls />
        </div>
      </CardContent>
    </Card>
  )
}
