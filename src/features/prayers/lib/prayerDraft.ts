const NEW_PRAYER_DRAFT_KEY = 'devo:new_prayer_draft'

export interface NewPrayerDraft {
  title: string
  body: string
}

/** Stores a prefilled prayer draft in sessionStorage before navigating to `/pray/new`. */
export function saveNewPrayerDraft(draft: NewPrayerDraft): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(NEW_PRAYER_DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Ignore storage errors
  }
}

/** Reads any pending prefilled prayer draft from sessionStorage. */
export function readNewPrayerDraft(): NewPrayerDraft | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(NEW_PRAYER_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<NewPrayerDraft>
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
    }
  } catch {
    return null
  }
}

/** Clears any pending prefilled prayer draft from sessionStorage. */
export function clearNewPrayerDraft(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(NEW_PRAYER_DRAFT_KEY)
  } catch {
    // Ignore storage errors
  }
}
