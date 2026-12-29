import { CheckCircle2, Download, Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/contexts/toast-context'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
}

interface SemanticBibleControlsProps {
  offlineBibleReady: boolean
  compact?: boolean
  showHeader?: boolean
  className?: string
}

/**
 * Displays Meaning Search add-on status, live setup progress, and
 * non-technical controls to enable, update, or remove it from this device.
 */
export function SemanticBibleControls({
  offlineBibleReady,
  compact = false,
  showHeader = true,
  className,
}: SemanticBibleControlsProps) {
  const { showToast } = useToast()
  const {
    summary,
    isLoadingSummary,
    isDownloaded,
    needsUpdate,
    rerankerEnabled,
    rerankerLoading,
    rerankerError,
    isSupported,
    isDownloading,
    isClearing,
    sync,
    startDownload,
    rebuildIndex,
    enableReranker,
    disableReranker,
    cancelDownload,
    removeIndex,
  } = useSemanticBible()

  const handleRemove = async () => {
    await removeIndex()
    showToast({ message: 'Meaning Search removed' })
  }

  const showProgressBar = isDownloading || isClearing || rerankerLoading

  let progressLabel = ''
  if (sync.phase === 'downloading-vectors') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Downloading search data… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Downloading search data…'
    }
  } else if (sync.phase === 'loading-model') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Setting up Meaning Search… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Setting up Meaning Search…'
    }
  } else if (sync.phase === 'loading-reranker') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Enabling Enhanced Accuracy… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Enabling Enhanced Accuracy…'
    }
  } else if (sync.phase === 'indexing') {
    progressLabel = 'Finishing setup…'
  } else if (sync.phase === 'clearing') {
    progressLabel = 'Removing Meaning Search…'
  }

  const lastUpdatedLabel =
    summary?.downloadedAt != null ? formatReadableDate(new Date(summary.downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isDownloaded ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Meaning Search</span>
            {isDownloaded && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {needsUpdate ? 'Update available' : 'Enabled'}
              </Badge>
            )}
          </div>
        )}

        {isLoadingSummary ? (
          <p className="text-xs text-muted-foreground">Checking availability…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            Meaning Search isn’t supported in this browser.
          </p>
        ) : !offlineBibleReady ? (
          <p className="text-xs text-muted-foreground">
            Enable Offline Bible above first to search Scripture by topic, theme, or question on
            your device.
          </p>
        ) : isDownloaded && summary ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Ready on this device{lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''}. Search
              by topic, theme, or question privately and offline.
            </p>
            {needsUpdate && (
              <p className="text-xs font-medium text-primary">
                An update is available for better search results.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Find passages by topic, theme, or question—even when you don’t remember the exact words.
            Runs privately and offline on your device (~37 MB download).
          </p>
        )}
      </div>

      {showProgressBar && (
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

      {rerankerError && (
        <p role="alert" className="text-xs text-destructive">
          {rerankerError}
        </p>
      )}

      {isSupported && offlineBibleReady && !isLoadingSummary && (
        <div className="flex flex-wrap items-center gap-2">
          {showProgressBar ? (
            !isClearing &&
            !rerankerLoading && (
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
          ) : isDownloaded ? (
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
                {needsUpdate ? 'Update' : 'Refresh'}
              </Button>
              <HoldToDeleteButton
                durationMs={1500}
                label="Remove"
                holdingLabel="Hold to remove"
                deletingLabel="Removing…"
                ariaLabel="Hold to remove Meaning Search"
                onConfirm={handleRemove}
              />
            </>
          ) : (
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
              Enable Meaning Search
            </Button>
          )}
        </div>
      )}

      {!compact && isSupported && offlineBibleReady && isDownloaded && !isDownloading && !isClearing && (
        <div className="rounded-lg border border-border/70 bg-muted/25 p-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-foreground">Enhanced Accuracy</span>
                {rerankerEnabled && (
                  <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                    Enabled
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Takes a closer look at top Meaning Search matches for even better results (~22 MB
                download).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rerankerLoading}
              className="shrink-0"
              onClick={() => {
                hapticTap()
                if (rerankerEnabled) {
                  disableReranker()
                } else {
                  void enableReranker()
                }
              }}
            >
              {rerankerLoading ? 'Enabling…' : rerankerEnabled ? 'Turn Off' : 'Enable'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
