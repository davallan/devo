import { BookOpen, CheckCircle2, Download, Loader2, RefreshCw, X } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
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
  /** Optional context message shown when surfaced inline for an action that requires Offline Bible. */
  contextNote?: string
  className?: string
}

/**
 * Displays Offline Bible add-on status, live download/setup progress, and
 * non-technical controls to enable, update, or remove it from this device.
 */
export function OfflineBibleControls({
  showHeader = true,
  contextNote,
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

  const handleRemove = async () => {
    await removeDatabase()
    showToast({ message: 'Offline Bible removed' })
  }

  const errorMessage = sync.error ?? (meta?.status === 'error' ? meta.error : null)

  let progressPct: number | null = null
  let progressLabel = ''

  if (sync.phase === 'downloading') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressPct = Math.min(100, Math.round((sync.loadedBytes / sync.totalBytes) * 100))
      progressLabel = `Downloading Bible… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else if (sync.loadedBytes > 0) {
      progressLabel = `Downloading Bible… ${formatMegabytes(sync.loadedBytes)}`
    } else {
      progressLabel = 'Downloading Berean Standard Bible…'
    }
  } else if (sync.phase === 'indexing') {
    progressPct =
      sync.totalBooks > 0
        ? Math.min(100, Math.round((sync.completedBooks / sync.totalBooks) * 100))
        : 0
    progressLabel = `Setting up Offline Bible… ${sync.completedBooks} / ${sync.totalBooks} books`
  } else if (sync.phase === 'clearing') {
    progressLabel = 'Removing Offline Bible…'
  }

  const lastUpdatedLabel =
    meta?.downloadedAt != null ? formatReadableDate(new Date(meta.downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isReady ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Offline Bible</span>
            {isReady && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {needsRebuild ? 'Update available' : 'Enabled'}
              </Badge>
            )}
          </div>
        )}

        {isLoadingMeta ? (
          <p className="text-xs text-muted-foreground">Checking availability…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            Offline Bible isn’t supported in this browser.
          </p>
        ) : isReady && meta ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Available offline on this device ({meta.chapterCount.toLocaleString()} chapters
              {lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''}). Unlocks full-text search
              and faster previews.
            </p>
            {needsRebuild && (
              <p className="text-xs font-medium text-primary">
                An update is available with improved formatting and search results.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {contextNote
              ? contextNote
              : cachedChapterCount > 0
                ? `Read any chapter without an internet connection and search the full Bible. ${cachedChapterCount.toLocaleString()} ${
                    cachedChapterCount === 1 ? 'chapter is' : 'chapters are'
                  } already saved from recent reading.`
                : 'Read any chapter without an internet connection, search the full Bible, and load saved highlights and bookmarks faster (~25 MB download).'}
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
                {needsRebuild ? 'Update' : 'Refresh'}
              </Button>
              <HoldToDeleteButton
                durationMs={1500}
                label="Remove"
                holdingLabel="Hold to remove"
                deletingLabel="Removing…"
                ariaLabel="Hold to remove Offline Bible"
                onConfirm={handleRemove}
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
                Enable Offline Bible
              </Button>
              {hasStoredData && (
                <HoldToDeleteButton
                  durationMs={1500}
                  label="Remove"
                  holdingLabel="Hold to remove"
                  deletingLabel="Removing…"
                  ariaLabel="Hold to remove saved Offline Bible files"
                  onConfirm={handleRemove}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
