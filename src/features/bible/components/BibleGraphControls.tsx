import { Link } from '@tanstack/react-router'
import { Clock, Download, GitBranch, MapPin, RefreshCw, X } from 'lucide-react'
import { AddonRowLayout } from '@/components/shared/AddonRowLayout'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/contexts/toast-context'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface BibleGraphControlsProps {
  showHeader?: boolean
  className?: string
}

/**
 * Displays Bible Graph Data (Theographic) add-on status, offline directory controls,
 * and an on/off switch in Settings → Add-ons.
 */
export function BibleGraphControls({
  showHeader = true,
  className,
}: BibleGraphControlsProps) {
  const { showToast } = useToast()
  const {
    directory,
    isLoadingDirectory,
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
  } = useBibleGraph()

  const handleRemove = async () => {
    await remove()
    showToast({ message: 'Bible Graph Data removed' })
  }

  const lastUpdatedLabel =
    directory?.downloadedAt != null ? formatReadableDate(new Date(directory.downloadedAt)) : null

  const description = isLoadingDirectory ? (
    'Checking availability…'
  ) : !isSupported ? (
    'Not supported in this browser.'
  ) : isDownloaded && directory ? (
    isEnabled ? (
      'Chapter context, people, places, and the interactive Timeline.'
    ) : (
      'Saved on this device—currently turned off.'
    )
  ) : (
    'Explore biblical people, places, family trees, and an interactive timeline (~825 KB).'
  )

  const action =
    !isSupported || isLoadingDirectory ? null : isBusy ? (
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
        ariaLabel="Toggle Bible Graph Data"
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
    isSupported && !isLoadingDirectory && !isBusy && isDownloaded ? (
      <>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {isEnabled && (
            <>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="-ml-2 h-8 gap-1.5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                onClick={() => hapticTap()}
              >
                <Link to="/bible/timeline">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Timeline</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-8 gap-1.5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                onClick={() => hapticTap()}
              >
                <Link to="/bible/graph">
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Graph</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-8 gap-1.5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                onClick={() => hapticTap()}
              >
                <Link to="/bible/map">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Map</span>
                </Link>
              </Button>
            </>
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
            ariaLabel="Hold to remove Bible Graph Data"
            title="Hold to remove Bible Graph Data"
            onConfirm={handleRemove}
          />
        </div>
      </>
    ) : null

  return (
    <AddonRowLayout
      icon={<GitBranch className="h-4 w-4" />}
      active={isActive}
      title="Bible Graph Data"
      badge={
        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
          Experimental
        </Badge>
      }
      description={description}
      action={action}
      showHeader={showHeader}
      progress={
        isBusy
          ? {
              label: isDownloading
                ? 'Downloading Bible Graph directory…'
                : isClearing
                  ? 'Removing Bible Graph Data…'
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
