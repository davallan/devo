import { CheckCircle2, Download, HardDrive, Loader2, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
}

interface OfflineBibleControlsProps {
  compact?: boolean
  className?: string
}

/**
 * Displays offline Berean Standard Bible storage status, live download/indexing
 * progress, and controls to download, cancel, or clear IndexedDB data.
 */
export function OfflineBibleControls({ compact = false, className }: OfflineBibleControlsProps) {
  const {
    meta,
    isLoadingMeta,
    isReady,
    isSupported,
    isBusy,
    sync,
    startDownload,
    cancelDownload,
    clearOffline,
  } = useOfflineBible()

  const errorMessage = sync.error ?? (meta?.status === 'error' ? meta.error : null)

  let progressPct: number | null = null
  let progressLabel = ''

  if (sync.phase === 'downloading') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressPct = Math.min(100, Math.round((sync.loadedBytes / sync.totalBytes) * 100))
      progressLabel = `Downloading BSB… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else if (sync.loadedBytes > 0) {
      progressLabel = `Downloading BSB… ${formatMegabytes(sync.loadedBytes)}`
    } else {
      progressLabel = 'Downloading Berean Standard Bible…'
    }
  } else if (sync.phase === 'indexing') {
    progressPct =
      sync.totalBooks > 0
        ? Math.min(100, Math.round((sync.completedBooks / sync.totalBooks) * 100))
        : 0
    progressLabel = `Indexing for search… ${sync.completedBooks} / ${sync.totalBooks} books`
  } else if (sync.phase === 'clearing') {
    progressLabel = 'Clearing offline Bible data…'
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5">
            {isReady ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <HardDrive className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Offline Bible &amp; Search</span>
          </div>

          {isLoadingMeta ? (
            <p className="text-xs text-muted-foreground">Checking offline storage…</p>
          ) : !isSupported ? (
            <p className="text-xs text-muted-foreground">
              Offline Bible storage is unavailable in this browser environment.
            </p>
          ) : isReady && meta ? (
            <p className="text-xs text-muted-foreground">
              Berean Standard Bible saved on this device ({meta.chapterCount.toLocaleString()}{' '}
              chapters · {meta.verseCount.toLocaleString()} verses). Passages load offline-first and
              full-text search is ready.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Download the full Berean Standard Bible to read any chapter offline and enable instant
              full-text search.
            </p>
          )}
        </div>
      </div>

      {isBusy && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>{progressLabel}</span>
            </span>
            {progressPct !== null && (
              <span className="tabular-nums font-medium text-foreground">{progressPct}%</span>
            )}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full bg-primary transition-[width] duration-200',
                progressPct === null && 'w-1/3 animate-pulse',
              )}
              style={progressPct !== null ? { width: `${progressPct}%` } : undefined}
            />
          </div>
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      )}

      {isSupported && !isLoadingMeta && (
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                void clearOffline()
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Offline Data
            </Button>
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
              Download Offline Bible
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
