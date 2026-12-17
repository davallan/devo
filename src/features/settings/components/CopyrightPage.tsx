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
    <div className="space-y-5 pb-6 pt-4 sm:pt-6">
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
          <CardTitle className="text-base">Bible Cross References</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Scripture cross references are provided by OpenBible.info via the Free Use Bible API and
            are licensed under the Creative Commons Attribution 4.0 International License (CC BY 4.0).
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="https://www.openbible.info/labs/cross-references/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              openbible.info
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              CC BY 4.0
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
