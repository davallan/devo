import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/contexts/auth-context'
import { hasSeenWelcome } from '@/lib/welcomeVisit'

/**
 * Resolves the root `/` route once auth state is ready:
 * - First-time unauthenticated visitors land on `/welcome`.
 * - Authenticated users and returning visitors go straight to `/read`.
 */
export function IndexRedirect() {
  const { isPublicMode } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isPublicMode && !hasSeenWelcome()) {
      void navigate({ to: '/welcome', replace: true })
    } else {
      void navigate({ to: '/read', replace: true })
    }
  }, [isPublicMode, navigate])

  return <LoadingSpinner fullScreen />
}
