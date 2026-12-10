import { AppShell } from '@/components/layout/AppShell'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/contexts/auth-context'
import { TimersProvider } from '@/contexts/TimersContext'
import { AuthScreen } from '@/features/auth/components/AuthScreen'

export function RootLayout() {
  const { user, loading, isFirebaseConfigured } = useAuth()

  if (loading) {
    return <LoadingSpinner fullScreen />
  }

  if (isFirebaseConfigured && !user) {
    return <AuthScreen />
  }

  return (
    <TimersProvider>
      <AppShell />
    </TimersProvider>
  )
}
