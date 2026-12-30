import { CheckCircle2, Download, Eye, Loader2, RefreshCw, Sunrise, X } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/contexts/toast-context'
import { useVerseOfTheDay } from '@/features/bible/hooks/useVerseOfTheDay'
import { requestOpenVerseOfTheDay } from '@/features/bible/lib/verseOfTheDay'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface VerseOfTheDayControlsProps {
  offlineBibleReady: boolean
  showHeader?: boolean
  className?: string
}

/**
 * Displays Verse of the Day add-on status, offline dataset download/refresh controls,
 * and a toggle to enable or disable daily launch display on this device.
 */
export function VerseOfTheDayControls({
  offlineBibleReady,
  showHeader = true,
  className,
}: VerseOfTheDayControlsProps) {
  const { showToast } = useToast()
  const {
    dataset,
    isLoadingDataset,
    isDownloaded,
    isEnabled,
    isActive,
    isSupported,
    isBusy,
    isDownloading,
    isClearing,
    sync,
    enable,
    disable,
    refresh,
    remove,
    cancel,
  } = useVerseOfTheDay()

  const handleRemove = async () => {
    await remove()
    showToast({ message: 'Verse of the Day removed' })
  }

  const lastUpdatedLabel =
    dataset?.downloadedAt != null ? formatReadableDate(new Date(dataset.downloadedAt)) : null

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isActive ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Sunrise className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Verse of the Day</span>
            {isDownloaded && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {isEnabled ? 'Enabled' : 'Off'}
              </Badge>
            )}
          </div>
        )}

        {isLoadingDataset ? (
          <p className="text-xs text-muted-foreground">Checking availability…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            Verse of the Day isn’t supported in this browser.
          </p>
        ) : !offlineBibleReady ? (
          <p className="text-xs text-muted-foreground">
            Enable Offline Bible above first to show a daily Verse of the Day completely offline on
            this device (~70 KB download).
          </p>
        ) : isDownloaded && dataset ? (
          <p className="text-xs text-muted-foreground">
            {isEnabled
              ? `Ready offline (${dataset.verseCount.toLocaleString()} curated verses${
                  lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''
                }). Shows on your first open each day and anytime in the Command Palette.`
              : `Downloaded on this device (${dataset.verseCount.toLocaleString()} verses), currently turned off.`}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Show a curated daily Scripture verse the first time you open Devo each day—and reopen
            it anytime from the Command Palette. Downloads the verse and holiday list for offline
            use (~70 KB).
          </p>
        )}
      </div>

      {isBusy && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          <span>
            {isDownloading
              ? 'Downloading Verse of the Day list…'
              : isClearing
                ? 'Removing Verse of the Day…'
                : 'Updating…'}
          </span>
        </div>
      )}

      {sync.error && (
        <p role="alert" className="text-xs text-destructive">
          {sync.error}
        </p>
      )}

      {isSupported && offlineBibleReady && !isLoadingDataset && (
        <div className="flex flex-wrap items-center gap-2">
          {isBusy ? (
            isDownloading && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  cancel()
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
                variant={isEnabled ? 'outline' : 'default'}
                size="sm"
                onClick={() => {
                  hapticTap()
                  if (isEnabled) {
                    disable()
                  } else {
                    void enable()
                  }
                }}
              >
                {isEnabled ? 'Turn Off' : 'Turn On'}
              </Button>
              {isEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    requestOpenVerseOfTheDay()
                  }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  View Today’s Verse
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  void refresh()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
              <HoldToDeleteButton
                durationMs={1500}
                label="Remove"
                holdingLabel="Hold to remove"
                deletingLabel="Removing…"
                ariaLabel="Hold to remove Verse of the Day"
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
                void enable()
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Enable Verse of the Day
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
