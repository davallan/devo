import { CheckCircle2, Download, HardDrive, Loader2, RefreshCw, X } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Button } from '@/components/ui/button'
import { useToast } from '@/contexts/toast-context'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
}

interface OfflineBibleControlsProps {
  compact?: boolean
  showHeader?: boolean
  className?: string
}

/**
 * Displays offline Berean Standard Bible storage status, live download/indexing
 * progress, and controls to download, rebuild with a fresh fetch, or remove
 * the local IndexedDB database.
 */
export function OfflineBibleControls({
  showHeader = true,
  className,
}: OfflineBibleControlsProps) {
  const { showToast } = useToast()
  const {
    meta,
    cachedChapterCount,
    isLoadingMeta,
    isReady,
    needsRebuild,
    hasStoredData,
    isSupported,
    isBusy,
    sync,
    startDownload,
    rebuildDatabase,
    cancelDownload,
    removeDatabase,
  } = useOfflineBible()

  const handleRemoveDatabase = async () => {
    await removeDatabase()
    showToast({ message: 'Offline Bible database removed' })
  }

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
    progressLabel = 'Removing offline Bible database…'
  }

  const lastUpdatedLabel =
    meta?.downloadedAt != null ? formatReadableDate(new Date(meta.downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex items-center gap-1.5">
            {isReady ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <HardDrive className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Offline Bible &amp; Search</span>
          </div>
        )}

        {isLoadingMeta ? (
          <p className="text-xs text-muted-foreground">Checking offline storage…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            Offline Bible storage is unavailable in this browser environment.
          </p>
        ) : isReady && meta ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Berean Standard Bible saved on this device ({meta.chapterCount.toLocaleString()}{' '}
              chapters · {meta.verseCount.toLocaleString()} verses
              {lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''}).
            </p>
            {needsRebuild && (
              <p className="text-xs font-medium text-primary">
                An updated search index format is available. Rebuild the database to refresh text
                formatting and search results.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {cachedChapterCount > 0
              ? `${cachedChapterCount.toLocaleString()} ${
                  cachedChapterCount === 1 ? 'chapter' : 'chapters'
                } cached locally from recent reading. Download the full Berean Standard Bible for complete offline access and full-text search.`
              : 'Download the full Berean Standard Bible to read any chapter offline and enable instant full-text search.'}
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
            <>
              <Button
                type="button"
                variant={needsRebuild ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  hapticTap()
                  void rebuildDatabase()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rebuild Database
              </Button>
              <HoldToDeleteButton
                durationMs={1500}
                label="Remove Database"
                holdingLabel="Hold to remove"
                deletingLabel="Removing…"
                ariaLabel="Hold to remove offline Bible database"
                onConfirm={handleRemoveDatabase}
              />
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  hapticTap()
                  void startDownload()
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Download Offline Bible
              </Button>
              {hasStoredData && (
                <HoldToDeleteButton
                  durationMs={1500}
                  label="Remove Database"
                  holdingLabel="Hold to remove"
                  deletingLabel="Removing…"
                  ariaLabel="Hold to remove offline Bible database"
                  onConfirm={handleRemoveDatabase}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
