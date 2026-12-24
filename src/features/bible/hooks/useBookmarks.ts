import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteField, doc, onSnapshot, setDoc, type FieldValue } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import {
  type BookmarkEntry,
  makeBookmarkKey,
  parseBookmarkKey,
} from '@/features/bible/lib/bookmarks'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

const LOCAL_STORAGE_KEY = 'devo:bookmarks:v1'
const LOCAL_UPDATED_EVENT = 'devo:bookmarks-updated'

function toEpochMillis(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return Date.now()
  return raw < 10_000_000_000 ? raw * 1000 : raw
}

function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function normalizeBookmarksMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, number> = {}
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseBookmarkKey(key, toEpochMillis(val))
    if (!parsed) continue
    out[parsed.key] = parsed.createdAt
  }
  return out
}

function loadLocalBookmarks(): Record<string, number> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return normalizeBookmarksMap(parsed)
  } catch {
    return {}
  }
}

function saveLocalBookmarks(map: Record<string, number>): void {
  if (typeof window === 'undefined') return
  try {
    const compact: Record<string, number> = {}
    for (const [key, ts] of Object.entries(map)) {
      compact[key] = Math.floor(ts / 1000)
    }
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(compact))
    window.dispatchEvent(new CustomEvent(LOCAL_UPDATED_EVENT))
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Syncs compact Scripture bookmarks (`BOOKID:CHAPTER` or `BOOKID:CHAPTER:VERSE`)
 * in a single Firestore document (`users/{uid}/study/bookmarks`) with localStorage fallback.
 */
export function useBookmarks() {
  const { user, isPublicMode } = useAuth()
  const isLocalOnly = !db
  const [localMap, setLocalMap] = useState<Record<string, number>>(() =>
    isLocalOnly ? loadLocalBookmarks() : {},
  )
  const [remoteState, setRemoteState] = useState<{
    uid: string
    items: Record<string, number>
    error: string | null
  } | null>(null)

  const remoteStateRef = useRef(remoteState)
  const activeUidRef = useRef(user?.uid ?? null)
  useEffect(() => {
    remoteStateRef.current = remoteState
  }, [remoteState])
  useEffect(() => {
    activeUidRef.current = user?.uid ?? null
  }, [user])

  useEffect(() => {
    if (!isLocalOnly) return
    const refresh = () => setLocalMap(loadLocalBookmarks())
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STORAGE_KEY || e.key === null) refresh()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(LOCAL_UPDATED_EVENT, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(LOCAL_UPDATED_EVENT, refresh)
    }
  }, [isLocalOnly])

  useEffect(() => {
    if (!db || !user || isPublicMode) return

    const uid = user.uid
    const docRef = doc(db, 'users', uid, 'study', 'bookmarks')
    const unsub = onSnapshot(
      docRef,
      (snap) => {
        const data = snap.exists() ? normalizeBookmarksMap(snap.data().items) : {}
        setRemoteState({ uid, items: data, error: null })
      },
      (err) => {
        console.error('Failed to sync bookmarks:', err)
        setRemoteState((prev) => ({
          uid,
          items: prev?.uid === uid ? prev.items : {},
          error: 'Could not load bookmarks. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user, isPublicMode])

  const bookmarkMap = useMemo(
    () =>
      isPublicMode
        ? {}
        : isLocalOnly
          ? localMap
          : user && remoteState?.uid === user.uid
            ? remoteState.items
            : {},
    [isPublicMode, isLocalOnly, localMap, user, remoteState],
  )

  const bookmarks = useMemo<BookmarkEntry[]>(() => {
    const entries: BookmarkEntry[] = []
    for (const [key, createdAt] of Object.entries(bookmarkMap)) {
      const parsed = parseBookmarkKey(key, createdAt)
      if (parsed) entries.push(parsed)
    }
    return entries.sort((a, b) => b.createdAt - a.createdAt)
  }, [bookmarkMap])

  const loading = Boolean(db && user && !isPublicMode) && remoteState?.uid !== user?.uid
  const error =
    !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  const applyUpdate = useCallback(
    async (
      updater: (prev: Record<string, number>) => Record<string, number>,
      itemsPatch: Record<string, number | FieldValue>,
    ) => {
      if (isPublicMode) return
      if (isLocalOnly) {
        setLocalMap((prev) => {
          const next = updater(prev)
          saveLocalBookmarks(next)
          return next
        })
        return
      }
      if (!db || !user) return

      const uid = user.uid
      const previous = remoteStateRef.current?.uid === uid ? remoteStateRef.current : null
      setRemoteState((prev) => ({
        uid,
        items: updater(prev?.uid === uid ? prev.items : {}),
        error: null,
      }))

      try {
        await awaitFirestoreWrite(
          setDoc(
            doc(db, 'users', uid, 'study', 'bookmarks'),
            { items: itemsPatch },
            { merge: true },
          ),
        )
      } catch (err) {
        if (activeUidRef.current === uid && previous) {
          setRemoteState(previous)
        }
        throw err
      }
    },
    [isLocalOnly, isPublicMode, user],
  )

  const isBookmarked = useCallback(
    (bookId: string, chapter: number, verse?: number | null): boolean => {
      const key = makeBookmarkKey(bookId, chapter, verse)
      return key in bookmarkMap
    },
    [bookmarkMap],
  )

  const addBookmark = useCallback(
    async (bookId: string, chapter: number, verse?: number | null) => {
      const key = makeBookmarkKey(bookId, chapter, verse)
      const parsed = parseBookmarkKey(key, Date.now())
      if (!parsed) return
      const tsSec = nowEpochSeconds()
      const tsMs = tsSec * 1000
      await applyUpdate(
        (prev) => ({ ...prev, [parsed.key]: tsMs }),
        { [parsed.key]: tsSec },
      )
    },
    [applyUpdate],
  )

  const removeBookmark = useCallback(
    async (key: string) => {
      const parsed = parseBookmarkKey(key, Date.now())
      if (!parsed) return
      await applyUpdate(
        (prev) => {
          const next = { ...prev }
          delete next[parsed.key]
          return next
        },
        { [parsed.key]: deleteField() },
      )
    },
    [applyUpdate],
  )

  const toggleBookmark = useCallback(
    async (bookId: string, chapter: number, verse?: number | null): Promise<boolean> => {
      const key = makeBookmarkKey(bookId, chapter, verse)
      if (key in bookmarkMap) {
        await removeBookmark(key)
        return false
      }
      await addBookmark(bookId, chapter, verse)
      return true
    },
    [bookmarkMap, addBookmark, removeBookmark],
  )

  const bookmarkKeySet = useMemo(() => new Set(Object.keys(bookmarkMap)), [bookmarkMap])

  return {
    bookmarks,
    bookmarkMap,
    bookmarkKeySet,
    loading,
    error,
    isBookmarked,
    addBookmark,
    removeBookmark,
    toggleBookmark,
  }
}
