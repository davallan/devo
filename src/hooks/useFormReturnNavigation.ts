import { useCallback, useState } from 'react'
import { useCanGoBack, useRouter } from '@tanstack/react-router'
import { clearFormReturnHref, readFormReturnHref } from '@/lib/formReturn'

/**
 * Navigates back to the route the user came from when dismissing/canceling/completing
 * a dedicated form route, falling back to `fallbackHref` if no origin was recorded.
 */
export function useFormReturnNavigation(fallbackHref: string) {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const [returnHref] = useState(() => readFormReturnHref())

  const goBackFromForm = useCallback(
    (overrideFallback?: string) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
      const targetHref = readFormReturnHref() ?? returnHref
      clearFormReturnHref()

      if (canGoBack && targetHref) {
        router.history.back()
        return
      }

      void router.navigate({
        href: targetHref ?? overrideFallback ?? fallbackHref,
        replace: true,
      })
    },
    [canGoBack, fallbackHref, returnHref, router],
  )

  return {
    returnHref,
    goBackFromForm,
  }
}
