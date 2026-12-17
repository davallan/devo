import { Download, Share, X } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { dismissPwaInstall, promptPwaInstall } from '@/lib/pwaInstall'

/**
 * Unobtrusive install banner shown in browser sessions when the app is
 * installable (via `beforeinstallprompt` or iOS Safari Add to Home Screen).
 */
export function PwaInstallPrompt() {
  const { canPromptNative, showIosInstructions, isInstalled, isDismissed, isPrompting } =
    usePwaInstall()

  if (isInstalled || isDismissed || (!canPromptNative && !showIosInstructions)) {
    return null
  }

  const handleInstall = async () => {
    hapticTap()
    const outcome = await promptPwaInstall()
    if (outcome === 'accepted') {
      hapticSuccess()
    }
  }

  return (
    <div
      role="region"
      aria-label="Install Devo app"
      className="mb-4 flex items-center gap-3 rounded-xl border border-primary/20 bg-card/90 px-3.5 py-3 shadow-xs backdrop-blur-sm"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <DevoLogo className="h-5 w-5" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">Install Devo</p>
        {canPromptNative ? (
          <p className="text-xs text-muted-foreground">
            Add to your home screen for quick daily reading.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Tap <Share className="mx-0.5 inline h-3.5 w-3.5 align-text-bottom text-primary" aria-hidden="true" />
            <span className="sr-only">Share</span> then{' '}
            <span className="font-medium text-foreground">Add to Home Screen</span>.
          </p>
        )}
      </div>

      {canPromptNative && (
        <Button
          type="button"
          size="sm"
          disabled={isPrompting}
          onClick={() => void handleInstall()}
          className="shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Install
        </Button>
      )}

      <button
        type="button"
        aria-label="Dismiss install prompt"
        onClick={() => {
          hapticTap()
          dismissPwaInstall()
        }}
        className="-mr-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
