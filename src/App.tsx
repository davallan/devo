import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { AppRefreshOverlay } from '@/components/shared/AppRefreshSplash'
import { AuthProvider } from '@/contexts/AuthContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { queryClient } from '@/lib/queryClient'
import { router } from '@/router'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferencesProvider>
          <RouterProvider router={router} />
          <AppRefreshOverlay />
        </PreferencesProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
