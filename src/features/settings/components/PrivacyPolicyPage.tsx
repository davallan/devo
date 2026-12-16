import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'

const EFFECTIVE_DATE = 'December 15, 2026'
const OPERATOR_NAME = import.meta.env.VITE_OPERATOR_NAME?.trim() || 'the Devo app operator'
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || ''

export function PrivacyPolicyPage() {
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
        title="Privacy Policy"
        subtitle={`Effective ${EFFECTIVE_DATE}`}
        onBack={handleBack}
        backLabel="Back"
      />

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Overview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            Devo is operated by <strong className="font-medium text-foreground">{OPERATOR_NAME}</strong>{' '}
            and is designed as a quiet space for daily Scripture reading, reflection, and prayer.
            This policy explains what information the app collects, how it is stored and synced, and
            how you can control or delete your data.
          </p>
          <p>
            We do <strong className="font-medium text-foreground">not</strong> sell your personal
            data, display third-party advertisements, or share your prayers or reflections with
            external marketers.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Information We Collect</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="font-medium text-foreground">Account information:</strong> When you
              sign in with email/password or Google, Firebase Authentication stores your user ID,
              email address, and basic profile details provided by Google (if using Google Sign-In).
            </li>
            <li>
              <strong className="font-medium text-foreground">Prayers, notes &amp; reflections:</strong>{' '}
              Prayer titles, prayer notes, Bible margin notes, and daily reflection entries you
              create. Because prayers, margin notes, and reflections may contain sensitive personal
              or spiritual information, they are scoped strictly to your account.
            </li>
            <li>
              <strong className="font-medium text-foreground">Reading activity &amp; timers:</strong>{' '}
              Daily reading completion, active time spent on the Read, Reflect, and Pray tabs, your
              last location in the Bible reader, and your daily history of visited Bible chapters.
            </li>
            <li>
              <strong className="font-medium text-foreground">App preferences:</strong> Your chosen
              theme, reading plan tracks, typography settings, audio reader/speed, logo preference,
              and daily practice goal.
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Storage, Offline Cache &amp; Security</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            When signed in, your data is synced to{' '}
            <strong className="font-medium text-foreground">Google Cloud Firestore</strong> under
            your private account and protected by access controls so only your signed-in account can
            read or modify it.
          </p>
          <p>
            Data is encrypted in transit (HTTPS/TLS) and at rest by Google Cloud, though it is not
            end-to-end client-side encrypted. For offline reliability, Devo also caches your
            readings and entries locally on your device. You can clear local offline caches at any
            time from Settings.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Third-Party Services</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="font-medium text-foreground">Google Firebase:</strong> Provides
              authentication and cloud database sync.{' '}
              <a
                href="https://firebase.google.com/support/privacy"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
              >
                Firebase Privacy
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </li>
            <li>
              <strong className="font-medium text-foreground">Bible Text &amp; Audio Service:</strong>{' '}
              Berean Standard Bible (BSB) text and audio streams are fetched from an external Bible
              service. Standard network metadata (such as your IP address) is sent to retrieve
              passages, without any Devo account identifiers.
            </li>
            <li>
              <strong className="font-medium text-foreground">Google Fonts:</strong> Loads reading
              typography assets using standard web requests.
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Legal Basis, Retention &amp; Deletion</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            By creating an account and choosing to store prayers, reflections, and preferences, you
            explicitly consent to the processing and cloud syncing of that content solely to provide
            the app’s features to you. You may withdraw consent at any time by discontinuing use and
            deleting your account data.
          </p>
          <p>
            We retain your data only while your account remains active. You can edit or delete
            individual prayers and reflections directly inside the app at any time. To request
            complete deletion or export of your account and all synced cloud records, please contact{' '}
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
          <p>
            Devo is not directed to children under 13 (or the minimum age required in your
            jurisdiction), and we do not knowingly collect personal information from children.
          </p>
          <p className="pt-1 text-xs">
            See also our{' '}
            <Link to="/terms" className="font-medium text-primary underline underline-offset-4">
              Terms of Use
            </Link>{' '}
            and{' '}
            <Link to="/copyright" className="font-medium text-primary underline underline-offset-4">
              Copyright &amp; Scripture Attribution
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
