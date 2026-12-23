import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'
import { SemanticBibleControls } from '@/features/bible/components/SemanticBibleControls'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'

export function OfflineBibleSection() {
  const { isReady } = useOfflineBible()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Offline Bible &amp; Search</CardTitle>
        <CardDescription>
          Manage the local Berean Standard Bible database and optional on-device semantic search
          embeddings.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <OfflineBibleControls showHeader={false} />
        <div className="border-t pt-5">
          <SemanticBibleControls offlineBibleReady={isReady} />
        </div>
      </CardContent>
    </Card>
  )
}
