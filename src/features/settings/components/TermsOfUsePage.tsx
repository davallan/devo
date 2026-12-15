import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'

const EFFECTIVE_DATE = 'December 15, 2026'
const OPERATOR_NAME = import.meta.env.VITE_OPERATOR_NAME?.trim() || 'the Devo app operator'
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || ''
const GOVERNING_LAW =
  import.meta.env.VITE_GOVERNING_LAW?.trim() || 'the United States and your applicable local laws'

export function TermsOfUsePage() {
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
        title="Terms of Use"
        subtitle={`Effective ${EFFECTIVE_DATE}`}
        onBack={handleBack}
        backLabel="Back"
      />

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Acceptance of Terms</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Devo is provided by <strong className="font-medium text-foreground">{OPERATOR_NAME}</strong>.
            By creating an account or using Devo, you agree to these Terms of Use and our{' '}
            <Link to="/privacy" className="font-medium text-primary underline underline-offset-4">
              Privacy Policy
            </Link>
            . If you do not agree, please discontinue use of the application.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Your Content &amp; Ownership</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            You retain full ownership of all prayers, reflections, and notes you write in Devo. You
            grant Devo only the limited license necessary to store, sync, and display your content
            back to you across your devices.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Scripture &amp; Devotional Content</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Devo provides access to the Berean Standard Bible (BSB) via a third-party Bible
            service and Charles H. Spurgeon’s <span className="italic">Morning and Evening</span>{' '}
            devotional (public domain). See{' '}
            <Link to="/copyright" className="font-medium text-primary underline underline-offset-4">
              Copyright &amp; Scripture Attribution
            </Link>{' '}
            for full licensing details. External API and audio stream availability is not
            guaranteed.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Not Professional Advice</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Devo is provided strictly for personal spiritual reading, reflection, and prayer
            organization. Nothing in the application constitutes medical, psychological, legal, or
            professional pastoral counseling.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Acceptable Use &amp; Service Availability</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            You agree not to misuse the service, attempt unauthorized access to other users’
            accounts, or automate requests that overload our cloud infrastructure or third-party
            Bible APIs.
          </p>
          <p>
            Devo is provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis without
            warranties of any kind. While we use offline caching and cloud sync to protect your
            entries, clearing browser data before offline changes finish syncing can result in data
            loss. We may update, modify, or discontinue features over time, and may update these
            terms as the app evolves.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">
            Limitation of Liability, Governing Law &amp; Contact
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            To the maximum extent permitted by law, {OPERATOR_NAME} will not be liable for any
            indirect, incidental, special, consequential, or punitive damages, or any loss of data
            or content arising out of your use of Devo. You agree to indemnify and hold{' '}
            {OPERATOR_NAME} harmless from claims arising from your misuse of the service or
            violation of these terms.
          </p>
          <p>
            If any provision of these terms is found unenforceable, the remaining provisions will
            remain in full force and effect. These terms are governed by {GOVERNING_LAW}.
          </p>
          <p>
            Questions about these Terms of Use may be directed to{' '}
            {SUPPORT_EMAIL ? (
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-medium text-primary underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>
            ) : (
              'the app support contact'
            )}
            .
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
