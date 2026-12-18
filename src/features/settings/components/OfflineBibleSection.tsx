import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'

export function OfflineBibleSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Offline Bible</CardTitle>
        <CardDescription>
          Manage the local Berean Standard Bible database for offline reading and full-text search.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <OfflineBibleControls showHeader={false} />
      </CardContent>
    </Card>
  )
}
