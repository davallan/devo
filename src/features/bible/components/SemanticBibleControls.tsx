import { Download, RefreshCw, Sparkles, X } from 'lucide-react'
import { AddonRowLayout } from '@/components/shared/AddonRowLayout'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/contexts/toast-context'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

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
 * controls to enable, update, remove, or toggle Enhanced Accuracy.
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

  const description = isLoadingSummary ? (
    'Checking availability…'
  ) : !isSupported ? (
    'Not supported in this browser.'
  ) : !offlineBibleReady ? (
    'Requires Offline Bible above to search Scripture by topic, theme, or question.'
  ) : isDownloaded && summary ? (
    needsUpdate ? (
      <span>
        Private, on-device search by topic or theme.{' '}
        <span className="font-medium text-primary">An update is available.</span>
      </span>
    ) : (
      'Private, on-device search by topic, theme, or question.'
    )
  ) : (
    'Find passages by topic, theme, or question—even without exact words (~37 MB).'
  )

  const action =
    !isSupported || !offlineBibleReady || isLoadingSummary ? null : showProgressBar ? (
      !isClearing && !rerankerLoading ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            hapticTap()
            cancelDownload()
          }}
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </Button>
      ) : null
    ) : isDownloaded ? (
      needsUpdate ? (
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={() => {
            hapticTap()
            void rebuildIndex()
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update
        </Button>
      ) : null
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
        Enable
      </Button>
    )

  const footer =
    isSupported && offlineBibleReady && !isLoadingSummary && isDownloaded && !showProgressBar ? (
      <>
        <span className="text-[11px] text-muted-foreground">
          {lastUpdatedLabel ? `Updated ${lastUpdatedLabel}` : 'Ready on this device'}
        </span>
        <div className="flex items-center gap-1">
          {!needsUpdate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                hapticTap()
                void rebuildIndex()
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </Button>
          )}
          <HoldToDeleteButton
            iconOnly
            durationMs={1500}
            holdingLabel="Hold to remove"
            deletingLabel="Removing…"
            ariaLabel="Hold to remove Meaning Search"
            title="Hold to remove Meaning Search"
            onConfirm={handleRemove}
          />
        </div>
      </>
    ) : null

  return (
    <AddonRowLayout
      icon={<Sparkles className="h-4 w-4" />}
      active={isDownloaded && offlineBibleReady}
      title="Meaning Search"
      badge={
        isDownloaded && needsUpdate ? (
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            Update
          </Badge>
        ) : undefined
      }
      description={description}
      action={action}
      showHeader={showHeader}
      progress={showProgressBar ? { label: progressLabel, percent: sync.progress } : null}
      error={sync.error ?? rerankerError}
      footer={footer}
      className={className}
    >
      {!compact &&
        isSupported &&
        offlineBibleReady &&
        isDownloaded &&
        !isDownloading &&
        !isClearing && (
          <div className="mt-1 flex items-center justify-between gap-3 border-l-2 border-border/75 py-0.5 pl-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-medium text-foreground">Enhanced Accuracy</p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                Reranks top matches for higher relevance (~22 MB).
              </p>
            </div>
            <Switch
              checked={rerankerEnabled}
              disabled={rerankerLoading}
              ariaLabel="Toggle Enhanced Accuracy"
              onCheckedChange={(checked) => {
                hapticTap()
                if (checked) {
                  void enableReranker()
                } else {
                  disableReranker()
                }
              }}
            />
          </div>
        )}
    </AddonRowLayout>
  )
}
