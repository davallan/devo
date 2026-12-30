import { Download, Eye, RefreshCw, Sunrise, X } from 'lucide-react'
import { AddonRowLayout } from '@/components/shared/AddonRowLayout'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/contexts/toast-context'
import { useVerseOfTheDay } from '@/features/bible/hooks/useVerseOfTheDay'
import { requestOpenVerseOfTheDay } from '@/features/bible/lib/verseOfTheDay'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface VerseOfTheDayControlsProps {
  offlineBibleReady: boolean
  showHeader?: boolean
  className?: string
}

/**
 * Displays Verse of the Day add-on status, offline dataset controls,
 * and a switch to toggle daily launch display on this device.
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

  const description = isLoadingDataset ? (
    'Checking availability…'
  ) : !isSupported ? (
    'Not supported in this browser.'
  ) : !offlineBibleReady ? (
    'Requires Offline Bible above to display a daily verse offline (~70 KB).'
  ) : isDownloaded && dataset ? (
    isEnabled ? (
      'Shows a curated Scripture verse on your first open each day.'
    ) : (
      'Saved on this device—currently turned off.'
    )
  ) : (
    'Show a curated Scripture verse on your first open each day (~70 KB).'
  )

  const action =
    !isSupported || !offlineBibleReady || isLoadingDataset ? null : isBusy ? (
      isDownloading ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            hapticTap()
            cancel()
          }}
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </Button>
      ) : null
    ) : isDownloaded ? (
      <Switch
        checked={isEnabled}
        ariaLabel="Toggle Verse of the Day"
        onCheckedChange={(checked) => {
          hapticTap()
          if (checked) {
            void enable()
          } else {
            disable()
          }
        }}
      />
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
        Enable
      </Button>
    )

  const footer =
    isSupported && offlineBibleReady && !isLoadingDataset && !isBusy && isDownloaded ? (
      <>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {isEnabled && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 h-8 gap-1.5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
              onClick={() => {
                hapticTap()
                requestOpenVerseOfTheDay()
              }}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview today’s verse</span>
            </Button>
          )}
          {lastUpdatedLabel && (
            <span className="text-[11px] text-muted-foreground">Updated {lastUpdatedLabel}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              hapticTap()
              void refresh()
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <HoldToDeleteButton
            iconOnly
            durationMs={1500}
            holdingLabel="Hold to remove"
            deletingLabel="Removing…"
            ariaLabel="Hold to remove Verse of the Day"
            title="Hold to remove Verse of the Day"
            onConfirm={handleRemove}
          />
        </div>
      </>
    ) : null

  return (
    <AddonRowLayout
      icon={<Sunrise className="h-4 w-4" />}
      active={isActive && offlineBibleReady}
      title="Verse of the Day"
      description={description}
      action={action}
      showHeader={showHeader}
      progress={
        isBusy
          ? {
              label: isDownloading
                ? 'Downloading Verse of the Day list…'
                : isClearing
                  ? 'Removing Verse of the Day…'
                  : 'Updating…',
            }
          : null
      }
      error={sync.error}
      footer={footer}
      className={className}
    />
  )
}
