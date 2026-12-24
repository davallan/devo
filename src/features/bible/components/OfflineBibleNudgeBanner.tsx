import { useState } from 'react'
import { Download, Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { hapticTap } from '@/lib/haptics'

const DISMISSED_STORAGE_KEY = 'devo:offline_bible_nudge_dismissed:v1'
const DEFAULT_MIN_ITEMS = 10

function isNudgeDismissed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(DISMISSED_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

interface OfflineBibleNudgeBannerProps {
  /** Number of saved items (highlights or bookmarks) on this page. */
  itemCount: number
  /** Minimum saved items before showing the suggestion (defaults to 10). */
  minItems?: number
  /** Short context description, e.g. "instant highlight previews". */
  benefitLabel: string
}

/**
 * Subtle, dismissible banner encouraging heavy study-list users to download the
 * offline BSB Bible for instant previews and offline availability.
 */
export function OfflineBibleNudgeBanner({
  itemCount,
  minItems = DEFAULT_MIN_ITEMS,
  benefitLabel,
}: OfflineBibleNudgeBannerProps) {
  const { isLoadingMeta, isReady, isSupported, isBusy, sync, startDownload } = useOfflineBible()
  const [dismissed, setDismissed] = useState(() => isNudgeDismissed())

  if (
    dismissed ||
    !isSupported ||
    isLoadingMeta ||
    isReady ||
    (itemCount < minItems && !isBusy)
  ) {
    return null
  }

  const handleDismiss = () => {
    hapticTap()
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISSED_STORAGE_KEY, 'true')
    } catch {
      // Ignore storage quota errors
    }
  }

  const busyLabel =
    sync.phase === 'indexing'
      ? `Indexing offline Bible (${sync.completedBooks}/${sync.totalBooks} books)…`
      : sync.phase === 'clearing'
        ? 'Clearing offline Bible…'
        : sync.totalBytes && sync.totalBytes > 0
          ? `Downloading offline Bible (${Math.min(100, Math.round((sync.loadedBytes / sync.totalBytes) * 100))}%)…`
          : 'Downloading offline Bible…'

  return (
    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 text-xs">
      <div className="flex min-w-0 items-center gap-2.5">
        {isBusy ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        <p className="min-w-0 leading-snug text-foreground">
          {isBusy ? (
            <span>{busyLabel}</span>
          ) : (
            <span>
              Download the offline Bible for {benefitLabel} and offline access.
            </span>
          )}
        </p>
      </div>

      {!isBusy && (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs"
            onClick={() => {
              hapticTap()
              void startDownload()
            }}
          >
            Download
          </Button>
          <button
            type="button"
            aria-label="Dismiss offline Bible suggestion"
            onClick={handleDismiss}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
