import {
  type ApiDatasetVerses,
  type ApiDatasetVersesHoliday,
  pickVerseOfTheDay,
} from 'free-use-bible-api'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { extractChapterVerseText, fetchBsbPassage } from '@/features/bible/lib/bsbApi'
import {
  clearVerseOfTheDayDataset,
  DEFAULT_OFFLINE_TRANSLATION,
  getOfflineChapters,
  getVerseOfTheDayDataset,
  isIndexedDbAvailable,
  makeChapterKey,
  type OfflineVerseOfTheDayDataset,
  putVerseOfTheDayDataset,
  VERSE_OF_THE_DAY_DATASET_KEY,
  VERSE_OF_THE_DAY_DATASET_VERSION,
} from '@/features/bible/lib/offlineBibleDb'
import { queryClient } from '@/lib/queryClient'

const VOTD_DATASET_URL = 'https://bible.helloao.org/api/d/verse-of-the-day/verses.json'
const VOTD_ENABLED_KEY = 'devo.votd.enabled.v1'
const VOTD_LAST_SHOWN_DATE_KEY = 'devo.votd.lastShownDate.v1'
export const VERSE_OF_THE_DAY_DATASET_QUERY_KEY = ['verse-of-the-day-dataset'] as const
export const VERSE_OF_THE_DAY_OPEN_EVENT = 'devo:open-verse-of-the-day'

export interface VerseOfTheDaySyncState {
  phase: 'idle' | 'downloading' | 'clearing'
  enabled: boolean
  error: string | null
}

export interface ResolvedVerseOfTheDay {
  dateKey: string
  bookId: string
  bookName: string
  chapter: number
  verse: number
  endVerse?: number
  reference: string
  text: string
  holidayName?: string
}

function readEnabledPreference(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(VOTD_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

function writeEnabledPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(VOTD_ENABLED_KEY, '1')
    } else {
      window.localStorage.removeItem(VOTD_ENABLED_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasShownVerseOfTheDayForDate(dateKey: string): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(VOTD_LAST_SHOWN_DATE_KEY) === dateKey
  } catch {
    return false
  }
}

export function markVerseOfTheDayShown(dateKey: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(VOTD_LAST_SHOWN_DATE_KEY, dateKey)
  } catch {
    // Ignore storage errors
  }
}

/** Dispatches a global request to open the Verse of the Day overlay from anywhere in the app. */
export function requestOpenVerseOfTheDay(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(VERSE_OF_THE_DAY_OPEN_EVENT))
}

let state: VerseOfTheDaySyncState = {
  phase: 'idle',
  enabled: readEnabledPreference(),
  error: null,
}
let activeAbortController: AbortController | null = null
const listeners = new Set<() => void>()

function setState(patch: Partial<VerseOfTheDaySyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

export function getVerseOfTheDaySyncState(): VerseOfTheDaySyncState {
  return state
}

export function subscribeVerseOfTheDaySync(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isVerseOfTheDaySupported(): boolean {
  return isIndexedDbAvailable()
}

export function setVerseOfTheDayEnabled(enabled: boolean): void {
  writeEnabledPreference(enabled)
  setState({ enabled, error: null })
}

export function cancelVerseOfTheDayDownload(): void {
  if (activeAbortController) {
    activeAbortController.abort()
    activeAbortController = null
  }
  if (state.phase === 'downloading') {
    setState({ phase: 'idle', error: null })
  }
}

/**
 * Downloads the HelloAO `verse-of-the-day` curated verse & holiday dataset (~70 KB),
 * saves it to IndexedDB for offline picking, and enables the add-on.
 */
export async function downloadVerseOfTheDayDataset(options?: {
  rebuild?: boolean
}): Promise<OfflineVerseOfTheDayDataset | null> {
  if (state.phase === 'downloading' || state.phase === 'clearing') {
    return null
  }
  if (!isVerseOfTheDaySupported()) {
    setState({
      phase: 'idle',
      error: 'Verse of the Day offline storage isn’t supported in this browser.',
    })
    return null
  }

  const controller = new AbortController()
  activeAbortController = controller
  setState({ phase: 'downloading', error: null })

  try {
    const response = await fetch(VOTD_DATASET_URL, {
      signal: controller.signal,
      cache: options?.rebuild ? 'reload' : 'default',
    })
    if (!response.ok) {
      throw new Error(`Could not download Verse of the Day list (${response.status}).`)
    }

    const rawText = await response.text()
    const parsed = JSON.parse(rawText) as Partial<ApiDatasetVerses>
    if (!Array.isArray(parsed.verses) || parsed.verses.length === 0) {
      throw new Error('Downloaded Verse of the Day dataset was empty.')
    }

    const record: OfflineVerseOfTheDayDataset = {
      key: VERSE_OF_THE_DAY_DATASET_KEY,
      version: VERSE_OF_THE_DAY_DATASET_VERSION,
      verses: parsed.verses,
      holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
      verseCount: parsed.verses.length,
      byteLength: new TextEncoder().encode(rawText).byteLength,
      downloadedAt: Date.now(),
    }

    await putVerseOfTheDayDataset(record)
    writeEnabledPreference(true)
    queryClient.setQueryData(VERSE_OF_THE_DAY_DATASET_QUERY_KEY, record)
    void queryClient.invalidateQueries({ queryKey: ['verse-of-the-day-entry'] })
    setState({ phase: 'idle', enabled: true, error: null })
    return record
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      setState({ phase: 'idle', error: null })
      return null
    }
    setState({
      phase: 'idle',
      error:
        err instanceof Error
          ? err.message
          : 'Could not download Verse of the Day resources.',
    })
    return null
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null
    }
  }
}

/** Removes the cached Verse of the Day dataset from IndexedDB and disables the add-on. */
export async function removeVerseOfTheDayDataset(): Promise<void> {
  cancelVerseOfTheDayDownload()
  setState({ phase: 'clearing', error: null })
  try {
    await clearVerseOfTheDayDataset()
    writeEnabledPreference(false)
    queryClient.setQueryData(VERSE_OF_THE_DAY_DATASET_QUERY_KEY, null)
    void queryClient.invalidateQueries({ queryKey: ['verse-of-the-day-entry'] })
    setState({ phase: 'idle', enabled: false, error: null })
  } catch (err) {
    setState({
      phase: 'idle',
      error:
        err instanceof Error ? err.message : 'Could not remove Verse of the Day data.',
    })
  }
}

function findMatchingHoliday(
  holidays: readonly ApiDatasetVersesHoliday[],
  dateKey: string,
): ApiDatasetVersesHoliday | null {
  const parts = dateKey.split('-')
  if (parts.length !== 3) return null
  const month = Number.parseInt(parts[1] ?? '', 10)
  const day = Number.parseInt(parts[2] ?? '', 10)
  for (const holiday of holidays) {
    if (
      typeof holiday.month === 'number' &&
      typeof holiday.day === 'number' &&
      holiday.month === month &&
      holiday.day === day
    ) {
      return holiday
    }
    if (Array.isArray(holiday.dates) && holiday.dates.includes(dateKey)) {
      return holiday
    }
  }
  return null
}

/**
 * Deterministically picks the Verse of the Day for `dateKey` (`YYYY-MM-DD`, local calendar date)
 * using the HelloAO Verse of the Day Convention (`pickVerseOfTheDay`) and resolves its BSB text
 * offline-first from IndexedDB.
 */
export async function resolveVerseOfTheDay(
  dateKey: string,
  cachedDataset?: OfflineVerseOfTheDayDataset | null,
): Promise<ResolvedVerseOfTheDay | null> {
  const dataset = cachedDataset ?? (await getVerseOfTheDayDataset())
  if (!dataset || dataset.verses.length === 0) return null

  const picked = pickVerseOfTheDay(dataset.verses, dateKey, {
    holidays: dataset.holidays,
  })
  if (!picked) return null

  const bookId = picked.book.toUpperCase()
  const bookMeta = getBibleBook(bookId)
  const bookName = bookMeta?.name ?? bookId
  const chapter = picked.chapter
  const verse = picked.verse
  const endVerse =
    typeof picked.endVerse === 'number' && picked.endVerse > verse
      ? picked.endVerse
      : undefined

  const reference = endVerse
    ? `${bookName} ${chapter}:${verse}–${endVerse}`
    : `${bookName} ${chapter}:${verse}`

  const holiday = findMatchingHoliday(dataset.holidays, dateKey)
  const isHolidayVerse =
    holiday !== null && Array.isArray(picked.categories) && picked.categories.includes(holiday.id)

  // Offline-first lookup from the local BSB chapters store
  const chapterKey = makeChapterKey(bookId, chapter, DEFAULT_OFFLINE_TRANSLATION)
  const offlineMap = await getOfflineChapters([{ book: bookName, bookId, chapter }])
  let chapterRecord = offlineMap.get(chapterKey)

  if (!chapterRecord) {
    // Graceful online fallback if a chapter is missing locally
    const passage = await fetchBsbPassage(`${bookName} ${chapter}`, [
      { book: bookName, bookId, chapter },
    ])
    const fetched = passage.chapters[0]
    if (fetched) {
      chapterRecord = {
        key: chapterKey,
        translationId: DEFAULT_OFFLINE_TRANSLATION,
        bookId: fetched.bookId,
        bookName: fetched.bookName,
        chapterNumber: fetched.chapterNumber,
        chapter: fetched.chapter,
        audioLinks: fetched.audioLinks,
        updatedAt: Date.now(),
      }
    }
  }

  if (!chapterRecord) return null

  const text = extractChapterVerseText(
    {
      bookName: chapterRecord.bookName,
      bookId: chapterRecord.bookId,
      chapterNumber: chapterRecord.chapterNumber,
      chapter: chapterRecord.chapter,
      audioLinks: chapterRecord.audioLinks,
    },
    verse,
    endVerse ?? verse,
  )

  if (!text) return null

  return {
    dateKey,
    bookId,
    bookName,
    chapter,
    verse,
    endVerse,
    reference,
    text,
    holidayName: isHolidayVerse ? holiday.name : undefined,
  }
}
