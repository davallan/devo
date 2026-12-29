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
 * Displays opt-in on-device semantic Bible search status, live vector + model
 * download progress, and controls to enable, rebuild, or remove cached assets.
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
    engineReady,
    backend,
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

  const handleRemoveIndex = async () => {
    await removeIndex()
    showToast({ message: 'Semantic search data removed' })
  }

  const showProgressBar = isDownloading || isClearing || rerankerLoading

  let progressLabel = ''
  if (sync.phase === 'downloading-vectors') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Downloading Bible embeddings… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Downloading Bible embeddings…'
    }
  } else if (sync.phase === 'loading-model') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Loading on-device model… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Loading on-device embedding model…'
    }
  } else if (sync.phase === 'loading-reranker') {
    if (sync.totalBytes && sync.totalBytes > 0) {
      progressLabel = `Loading precision reranker… ${formatMegabytes(sync.loadedBytes)} / ${formatMegabytes(sync.totalBytes)}`
    } else {
      progressLabel = 'Loading precision reranker model…'
    }
  } else if (sync.phase === 'indexing') {
    progressLabel = 'Preparing in-browser vector index…'
  } else if (sync.phase === 'clearing') {
    progressLabel = 'Removing semantic search data…'
  }

  const lastUpdatedLabel =
    summary?.downloadedAt != null ? formatReadableDate(new Date(summary.downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex items-center gap-1.5">
            {isDownloaded ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Meaning Search</span>
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              Experimental
            </Badge>
            {engineReady && backend && (
              <span className="text-[11px] text-muted-foreground">
                · {backend === 'webgpu' ? 'WebGPU' : 'WASM'}
              </span>
            )}
          </div>
        )}

        {isLoadingSummary ? (
          <p className="text-xs text-muted-foreground">Checking semantic search cache…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            On-device semantic search requires IndexedDB, Web Workers, and WebAssembly.
          </p>
        ) : !offlineBibleReady ? (
          <p className="text-xs text-muted-foreground">
            Download the Offline Bible above first to enable private, on-device meaning search.
          </p>
        ) : isDownloaded && summary ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Ready on this device ({summary.chunkCount.toLocaleString()} passage vectors ·{' '}
              {formatMegabytes(summary.byteLength)} index + cached ONNX model
              {lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''}). Searches run 100% locally
              with no backend.
            </p>
            {needsUpdate && (
              <p className="text-xs font-medium text-primary">
                A newer semantic vector index is available. Rebuild to refresh passage embeddings.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Search the Bible by topic, question, or meaning—completely private and offline on your
            device. Downloads ~4 MB of passage vectors and caches a ~33 MB quantized embedding model
            in your browser.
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
                {needsUpdate ? 'Update Index' : 'Rebuild Index'}
              </Button>
              <HoldToDeleteButton
                durationMs={1500}
                label="Remove Semantic Data"
                holdingLabel="Hold to remove"
                deletingLabel="Removing…"
                ariaLabel="Hold to remove semantic search data"
                onConfirm={handleRemoveIndex}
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
                <span className="text-xs font-medium text-foreground">
                  Precision Cross-Encoder Reranker
                </span>
                {rerankerEnabled && (
                  <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                    Active
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Progressively re-scores the top 18 passages using a local ONNX cross-encoder (~22
                MB) for higher top-result accuracy.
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
              {rerankerLoading
                ? 'Loading…'
                : rerankerEnabled
                  ? 'Disable'
                  : 'Enable'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
