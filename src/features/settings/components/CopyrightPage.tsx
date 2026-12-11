import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function CopyrightPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/settings' })
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Copyright"
        subtitle="Scripture and devotional attribution"
        onBack={handleBack}
        backLabel="Back"
      />

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">ESV® Bible</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®),
            © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission.
            All rights reserved.
          </p>
          <p>
            <a
              href="https://www.esv.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              www.esv.org
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </p>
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
    </div>
  )
}
