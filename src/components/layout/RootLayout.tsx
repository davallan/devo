import { useEffect } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { AppShell } from '@/components/layout/AppShell'
import { AmbientGradientBackdrop } from '@/components/shared/AmbientGradientBackdrop'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/contexts/auth-context'
import { ActiveDateProvider } from '@/contexts/ActiveDateContext'
import { PassageAudioProvider } from '@/contexts/PassageAudioContext'
import { TimersProvider } from '@/contexts/TimersContext'

const PUBLIC_PATHS = new Set([
  '/',
  '/welcome',
  '/welcome/',
  '/read',
  '/bible',
  '/bible/',
  '/bible/browse',
  '/bible/search',
  '/privacy',
  '/terms',
  '/copyright',
  '/auth',
])

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname)
}

function PublicRouteRedirect({ pathname, href }: { pathname: string; href: string }) {
  const navigate = useNavigate()
  const isOnboarding = pathname === '/onboarding' || pathname.startsWith('/onboarding/')

  useEffect(() => {
    if (isOnboarding) {
      void navigate({ to: '/read', replace: true })
    } else {
      void navigate({
        to: '/auth',
        search: { mode: 'signin', redirect: href },
        replace: true,
      })
    }
  }, [href, isOnboarding, navigate])

  return <LoadingSpinner fullScreen />
}

export function RootLayout() {
  const { loading, isPublicMode } = useAuth()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const href = useRouterState({ select: (s) => s.location.href })

  let content: React.ReactNode
  if (loading) {
    content = <LoadingSpinner fullScreen />
  } else if (pathname === '/auth') {
    content = <Outlet />
  } else if (isPublicMode && !isPublicPath(pathname)) {
    content = <PublicRouteRedirect pathname={pathname} href={href} />
  } else {
    content = (
      <TimersProvider>
        <ActiveDateProvider>
          <PassageAudioProvider>
            <AppShell />
          </PassageAudioProvider>
        </ActiveDateProvider>
      </TimersProvider>
    )
  }

  return (
    <div className="relative isolate min-h-dvh bg-background text-foreground">
      <AmbientGradientBackdrop variant="app" />
      {content}
    </div>
  )
}
