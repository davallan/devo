import { Link } from '@tanstack/react-router'
import {
  CheckCircle2,
  Clock,
  Download,
  GitBranch,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/contexts/toast-context'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { formatReadableDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface BibleGraphControlsProps {
  showHeader?: boolean
  className?: string
}

/**
 * Displays Bible Graph Data (Theographic) add-on status, offline directory download/refresh
 * controls, and an on/off toggle in Settings → Add-ons.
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

  return (
    <div className={cn('space-y-3', className)}>
      <div className="min-w-0 space-y-1">
        {showHeader && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isActive ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <GitBranch className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="text-sm font-medium leading-none">Bible Graph Data</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              Experimental
            </Badge>
            {isDownloaded && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {isEnabled ? 'Enabled' : 'Off'}
              </Badge>
            )}
          </div>
        )}

        {isLoadingDirectory ? (
          <p className="text-xs text-muted-foreground">Checking availability…</p>
        ) : !isSupported ? (
          <p className="text-xs text-muted-foreground">
            Bible Graph Data isn’t supported in this browser.
          </p>
        ) : isDownloaded && directory ? (
          <p className="text-xs text-muted-foreground">
            {isEnabled
              ? `Ready on this device (${directory.people.length.toLocaleString()} people, ${directory.places.length.toLocaleString()} places, ${directory.events.length.toLocaleString()} events${
                  lastUpdatedLabel ? ` · updated ${lastUpdatedLabel}` : ''
                }). Unlocks chapter context, verse entity lookups, timeline, and entity search.`
              : `Downloaded on this device (${directory.people.length.toLocaleString()} people, ${directory.places.length.toLocaleString()} places, ${directory.events.length.toLocaleString()} events), currently turned off.`}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Explore biblical people, places, family relationships, and a chronological timeline
            right alongside each chapter, inside verse selection, and in search (~825 KB directory
            download; details cache as you read).
          </p>
        )}
      </div>

      {isBusy && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          <span>
            {isDownloading
              ? 'Downloading Bible Graph directory…'
              : isClearing
                ? 'Removing Bible Graph Data…'
                : 'Updating…'}
          </span>
        </div>
      )}

      {sync.error && (
        <p role="alert" className="text-xs text-destructive">
          {sync.error}
        </p>
      )}

      {isSupported && !isLoadingDirectory && (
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
                <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                  <Link to="/bible/timeline">
                    <Clock className="h-3.5 w-3.5" />
                    Timeline
                  </Link>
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
                ariaLabel="Hold to remove Bible Graph Data"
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
              Enable Bible Graph Data
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
