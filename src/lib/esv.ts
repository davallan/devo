export interface EsvPassageResult {
  canonical: string
  passagesHtml: string[]
}

const CACHE_PREFIX = 'devo:esv:v1:'
const USER_KEY_STORAGE = 'devo:esv_api_key'

export function getStoredEsvApiKey(): string {
  if (typeof window !== 'undefined') {
    const localKey = window.localStorage.getItem(USER_KEY_STORAGE)?.trim()
    if (localKey) return localKey
  }
  return (import.meta.env.VITE_ESV_API_KEY as string | undefined)?.trim() ?? ''
}

export function setStoredEsvApiKey(key: string): void {
  if (typeof window === 'undefined') return
  const trimmed = key.trim()
  if (trimmed) {
    window.localStorage.setItem(USER_KEY_STORAGE, trimmed)
  } else {
    window.localStorage.removeItem(USER_KEY_STORAGE)
  }
}

export async function fetchEsvPassage(reference: string, overrideKey?: string): Promise<EsvPassageResult> {
  const apiKey = overrideKey?.trim() || getStoredEsvApiKey()
  if (!apiKey) {
    throw new Error('ESV_API_KEY_MISSING')
  }

  const cacheKey = `${CACHE_PREFIX}${reference}`
  if (typeof window !== 'undefined') {
    const cached = window.localStorage.getItem(cacheKey)
    if (cached) {
      try {
        return JSON.parse(cached) as EsvPassageResult
      } catch {
        window.localStorage.removeItem(cacheKey)
      }
    }
  }

  const params = new URLSearchParams({
    q: reference,
    'include-passage-references': 'false',
    'include-verse-numbers': 'true',
    'include-first-verse-numbers': 'true',
    'include-footnotes': 'false',
    'include-headings': 'true',
    'include-short-copyright': 'true',
    'include-audio-link': 'false',
  })

  const response = await fetch(`https://api.esv.org/v3/passage/html/?${params.toString()}`, {
    headers: {
      Authorization: `Token ${apiKey}`,
    },
  })

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('ESV_API_KEY_INVALID')
    }
    throw new Error(`ESV API error (${response.status})`)
  }

  const data = (await response.json()) as {
    canonical: string
    passages: string[]
  }

  const result: EsvPassageResult = {
    canonical: data.canonical || reference,
    passagesHtml: data.passages || [],
  }

  if (typeof window !== 'undefined' && result.passagesHtml.length > 0) {
    try {
      window.localStorage.setItem(cacheKey, JSON.stringify(result))
    } catch {
      // Ignore storage quota errors
    }
  }

  return result
}
