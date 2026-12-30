import { BookOpen, Download, RefreshCw, X } from 'lucide-react'
import { AddonRowLayout } from '@/components/shared/AddonRowLayout'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/contexts/toast-context'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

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
 * controls to enable, refresh, or remove it from this device.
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

  const description = isLoadingMeta ? (
    'Checking availability…'
  ) : !isSupported ? (
    'Not supported in this browser.'
  ) : isReady && meta ? (
    needsRebuild ? (
      <span>
        Saved offline on this device.{' '}
        <span className="font-medium text-primary">An update is available.</span>
      </span>
    ) : (
      'Berean Standard Bible saved offline for reading and full-text search.'
    )
  ) : contextNote ? (
    contextNote
  ) : cachedChapterCount > 0 ? (
    `Download the full Bible for offline reading and search (~25 MB; ${cachedChapterCount.toLocaleString()} ${
      cachedChapterCount === 1 ? 'chapter' : 'chapters'
    } already cached).`
  ) : (
    'Download the full Berean Standard Bible for offline reading and search (~25 MB).'
  )

  const action =
    !isSupported || isLoadingMeta ? null : isBusy ? (
      sync.phase !== 'clearing' ? (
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
    ) : isReady ? (
      needsRebuild ? (
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={() => {
            hapticTap()
            void rebuildDatabase()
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
    isSupported && !isLoadingMeta && !isBusy && (isReady || hasStoredData) ? (
      <>
        <span className="text-[11px] text-muted-foreground">
          {isReady
            ? lastUpdatedLabel
              ? `Updated ${lastUpdatedLabel}`
              : 'Saved on this device'
            : 'Partial offline data saved'}
        </span>
        <div className="flex items-center gap-1">
          {isReady && !needsRebuild && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                hapticTap()
                void rebuildDatabase()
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
            ariaLabel="Hold to remove Offline Bible"
            title="Hold to remove Offline Bible"
            onConfirm={handleRemove}
          />
        </div>
      </>
    ) : null

  return (
    <AddonRowLayout
      icon={<BookOpen className="h-4 w-4" />}
      active={isReady}
      title="Offline Bible"
      badge={
        isReady && needsRebuild ? (
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            Update
          </Badge>
        ) : undefined
      }
      description={description}
      action={action}
      showHeader={showHeader}
      progress={isBusy ? { label: progressLabel, percent: progressPct } : null}
      error={errorMessage}
      footer={footer}
      className={className}
    />
  )
}
