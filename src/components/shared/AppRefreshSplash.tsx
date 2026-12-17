import { useEffect, useState } from 'react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { APP_REFRESH_EVENT } from '@/lib/pwaUpdate'
import { cn } from '@/lib/utils'

interface AppRefreshSplashProps {
  message?: string
  className?: string
}

/**
 * Branded full-screen splash matching the static `#root` markup in `index.html`
 * so PWA cache refreshes transition smoothly across `window.location.reload()`.
 */
export function AppRefreshSplash({
  message = 'Updating Devo…',
  className,
}: AppRefreshSplashProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'fixed inset-0 z-[100] flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-foreground',
        className,
      )}
    >
      <DevoLogo className="h-14 w-14 animate-pulse" />
      <p className="text-sm font-medium text-muted-foreground">{message}</p>
    </div>
  )
}

/** Listens for triggered app refreshes and fades in the splash before reload. */
export function AppRefreshOverlay() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const handleRefreshing = () => setVisible(true)
    window.addEventListener(APP_REFRESH_EVENT, handleRefreshing)
    return () => window.removeEventListener(APP_REFRESH_EVENT, handleRefreshing)
  }, [])

  if (!visible) return null

  return <AppRefreshSplash className="animate-splash-enter" />
}
