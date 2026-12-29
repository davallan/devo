const FORM_RETURN_HREF_KEY = 'devo:form_return_href'

/** Returns true for standalone full-viewport input form / tool routes. */
export function isStandaloneFormRoute(pathname: string): boolean {
  return (
    pathname === '/pray/new' ||
    pathname === '/reflect/edit' ||
    pathname === '/bible/verse-image' ||
    /^\/pray\/[^/]+\/edit$/.test(pathname)
  )
}

function getHrefPathname(href: string): string {
  const queryIdx = href.indexOf('?')
  const hashIdx = href.indexOf('#')
  const cutIdx =
    queryIdx === -1
      ? hashIdx
      : hashIdx === -1
        ? queryIdx
        : Math.min(queryIdx, hashIdx)
  return cutIdx === -1 ? href : href.slice(0, cutIdx)
}

function isValidReturnHref(href: string | null | undefined): href is string {
  if (!href || !href.startsWith('/') || href.startsWith('//')) return false
  const pathname = getHrefPathname(href)
  if (isStandaloneFormRoute(pathname)) return false
  if (pathname === '/onboarding' || pathname.startsWith('/onboarding/')) return false
  return true
}

/** Records the last non-form route URL so form cancellation/dismissal can return there. */
export function saveFormReturnHref(href: string): void {
  if (typeof window === 'undefined' || !isValidReturnHref(href)) return
  try {
    window.sessionStorage.setItem(FORM_RETURN_HREF_KEY, href)
  } catch {
    // Ignore storage errors
  }
}

/** Reads the recorded origin URL for the active dedicated form route, if valid. */
export function readFormReturnHref(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(FORM_RETURN_HREF_KEY)
    return isValidReturnHref(raw) ? raw : null
  } catch {
    return null
  }
}

/** Clears the recorded form return URL after returning from the form. */
export function clearFormReturnHref(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(FORM_RETURN_HREF_KEY)
  } catch {
    // Ignore storage errors
  }
}
