import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'

export function CopyrightPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { user } = useAuth()

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: user ? '/settings' : '/read' })
    }
  }

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Copyright"
        subtitle="Scripture and devotional attribution"
        onBack={handleBack}
        backLabel="Back"
      />

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Berean Standard Bible (BSB)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub,
            Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee. This text of
            God’s Word has been dedicated to the public domain (CC0 1.0).
          </p>
          <p>
            Scripture text and public-domain chapter audio are served via the Free Use Bible API.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="https://berean.bible"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              berean.bible
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://bible.helloao.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              bible.helloao.org
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Morning &amp; Evening Devotional</CardTitle>
        </CardHeader>
        <CardContent className="text-sm leading-relaxed text-muted-foreground">
          <p>
            Daily devotional readings are from Charles H. Spurgeon’s{' '}
            <span className="italic">Morning and Evening</span> (public domain).
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Theographic Bible Metadata &amp; Easton’s Dictionary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Optional Bible Graph Data (people, places, family relationships, events, and timeline)
            is powered by <span className="font-medium text-foreground">Theographic Bible Metadata</span>{' '}
            by Robert Rouse (Viz.Bible), licensed under Creative Commons Attribution-ShareAlike 4.0
            International (CC BY-SA 4.0), served via the Free Use Bible API. Historical descriptions
            include entries from Easton’s Bible Dictionary (public domain), and event dates follow
            Dr. Floyd Nolen Jones’s chronology.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="https://github.com/robertrouse/theographic-bible-metadata"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              Theographic on GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              CC BY-SA 4.0
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Biblical Atlas &amp; Map Cartography</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            The interactive Bible Map renders open-source vector map tiles via{' '}
            <span className="font-medium text-foreground">OpenFreeMap</span> built from{' '}
            <span className="font-medium text-foreground">© OpenStreetMap contributors</span>{' '}
            (ODbL 1.0), Natural Earth shaded relief (public domain), and AWS Open Data Terrarium
            elevation tiles with MapLibre GL JS.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              OpenStreetMap Copyright
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://openfreemap.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              OpenFreeMap
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
