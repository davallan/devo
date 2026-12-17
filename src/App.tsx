import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { AuthProvider } from '@/contexts/AuthContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { useResumeLayoutNudge } from '@/hooks/useResumeLayoutNudge'
import { queryClient } from '@/lib/queryClient'
import { router } from '@/router'

function App() {
  useResumeLayoutNudge()

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferencesProvider>
          <RouterProvider router={router} />
        </PreferencesProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
