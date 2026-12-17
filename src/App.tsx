import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { AuthProvider } from '@/contexts/AuthContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { useResumeViewportReparse } from '@/hooks/useResumeViewportReparse'
import { initPwaInstallListeners } from '@/lib/pwaInstall'
import { queryClient } from '@/lib/queryClient'
import { router } from '@/router'

initPwaInstallListeners()

function App() {
  useResumeViewportReparse()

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
