import { BookA, CheckCircle2, Download, Loader2, RefreshCw, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useStrongsConcordance } from '@/features/bible/hooks/useStrongsConcordance'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
}

interface StrongsControlsProps {
  offlineBibleReady: boolean
  compact?: boolean
  showHeader?: boolean
  className?: string
}

/**
 * Displays opt-in offline Strong's Concordance & Hebrew/Greek lexicon status,
 * live download/indexing progress, and install/rebuild/remove controls.
 */
export function StrongsControls({
  offlineBibleReady,
  compact = false,
  showHeader = true,
  className,
}: StrongsControlsProps) {
  const {
    isReady,
    needsUpdate,
    isSupported,
    isBusy,
    sync,
    lexiconCount,
    byteLength,
    downloadedAt,
    startDownload,
    rebuildIndex,
    cancelDownload,
    removeData,
  } = useStrongsConcordance()

  let progressLabel = ''
  if (sync.phase === 'downloading') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Downloading Strong’s data… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Downloading Strong’s Concordance…'
    }
  } else if (sync.phase === 'indexing') {
    progressLabel = `Indexing Strong’s codes… (${sync.completedBooks}/${sync.totalBooks} books)`
  } else if (sync.phase === 'clearing') {
    progressLabel = `Removing Strong’s data… (${sync.completedBooks}/${sync.totalBooks} books)`
  }

  const lastUpdatedLabel =
    downloadedAt != null ? formatReadableDate(new Date(downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex items-center gap-1.5">
            {isReady ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <BookA className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Strong’s Concordance</span>
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              Add-on
            </Badge>
          </div>
        )}

        {!isSupported ? (
          <p className="text-xs text-muted-foreground">
            Offline Strong’s search requires IndexedDB and Web Workers.
          </p>
        ) : !offlineBibleReady ? (
          <p className="text-xs text-muted-foreground">
            Download the Offline Bible above first to enable Strong’s Hebrew &amp; Greek code
            search.
          </p>
        ) : isReady ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Ready on this device
              {lexiconCount ? ` (${lexiconCount.toLocaleString()} Hebrew & Greek entries` : ''}
              {byteLength ? ` · ${formatMegabytes(byteLength)}` : ''}
              {lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''}
              {lexiconCount ? ')' : ''}. Search codes like{' '}
              <span className="font-medium text-foreground">G25</span> or{' '}
              <span className="font-medium text-foreground">H2617</span> in Keyword mode.
            </p>
            {needsUpdate && (
              <p className="text-xs font-medium text-primary">
                A newer Strong’s index is available. Update to refresh lexicon and verse mappings.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Search the BSB by Strong’s Hebrew and Greek numbers (e.g.{' '}
            <span className="font-medium text-foreground">G25</span>,{' '}
            <span className="font-medium text-foreground">H2617</span>) with inline lexicon
            definitions and aligned English word highlighting. Downloads ~10 MB (~2 MB compressed)
            using Berean Bible tables and OpenScriptures dictionaries.
          </p>
        )}
      </div>

      {isBusy && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>{progressLabel}</span>
            </span>
            {sync.progress !== null && (
              <span className="tabular-nums font-medium text-foreground">{sync.progress}%</span>
            )}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full bg-primary transition-[width] duration-200',
                sync.progress === null && 'w-1/3 animate-pulse',
              )}
              style={sync.progress !== null ? { width: `${sync.progress}%` } : undefined}
            />
          </div>
        </div>
      )}

      {sync.error && (
        <p role="alert" className="text-xs text-destructive">
          {sync.error}
        </p>
      )}

      {isSupported && offlineBibleReady && (
        <div className="flex flex-wrap items-center gap-2">
          {isBusy ? (
            sync.phase !== 'clearing' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  cancelDownload()
                }}
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
            )
          ) : isReady ? (
            <>
              <Button
                type="button"
                variant={needsUpdate ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  hapticTap()
                  void rebuildIndex()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {needsUpdate ? 'Update Index' : 'Rebuild Index'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  removeData()
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Strong’s Data
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant={compact ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                hapticTap()
                void startDownload()
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Enable Strong’s Concordance
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
