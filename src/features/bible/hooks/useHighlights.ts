import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteField, doc, onSnapshot, setDoc, type FieldValue } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import {
  type BibleHighlightRecord,
  type HighlightCategory,
  type HighlightColorKey,
  isHighlightColorKey,
  parseBibleHighlightKey,
  parseDevoHighlightKey,
  type ResolvedHighlightColor,
} from '@/features/bible/lib/highlights'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

interface StoredCategory {
  n?: unknown
  c?: unknown
}

interface StoredBibleHighlight {
  c?: unknown
  t?: unknown
}

interface HighlightsStoreState {
  categories: HighlightCategory[]
  bible: Record<string, BibleHighlightRecord>
  devo: Record<string, number>
}

const EMPTY_STATE: HighlightsStoreState = {
  categories: [],
  bible: {},
  devo: {},
}

const LOCAL_STORAGE_KEY = 'devo:highlights:v1'
const LOCAL_UPDATED_EVENT = 'devo:highlights-updated'

function toEpochMillis(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return Date.now()
  // Stored compactly as epoch seconds; convert to ms for UI formatting.
  return raw < 10_000_000_000 ? raw * 1000 : raw
}

function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function normalizeHighlightsDoc(raw: unknown): HighlightsStoreState {
  if (!raw || typeof raw !== 'object') return EMPTY_STATE
  const obj = raw as Record<string, unknown>

  const categories: HighlightCategory[] = []
  if (obj.cats && typeof obj.cats === 'object' && !Array.isArray(obj.cats)) {
    for (const [id, val] of Object.entries(obj.cats as Record<string, unknown>)) {
      if (!id || !val || typeof val !== 'object') continue
      const rec = val as StoredCategory
      const name = typeof rec.n === 'string' ? rec.n.trim() : ''
      if (!name) continue
      const color: HighlightColorKey = isHighlightColorKey(rec.c) ? rec.c : 'amber'
      categories.push({ id, name, color })
    }
  }
  categories.sort((a, b) => a.name.localeCompare(b.name))

  const bible: Record<string, BibleHighlightRecord> = {}
  if (obj.bible && typeof obj.bible === 'object' && !Array.isArray(obj.bible)) {
    for (const [rawKey, val] of Object.entries(obj.bible as Record<string, unknown>)) {
      const parsed = parseBibleHighlightKey(rawKey)
      if (!parsed || !val || typeof val !== 'object') continue
      const rec = val as StoredBibleHighlight
      const categoryId = typeof rec.c === 'string' && rec.c.trim() ? rec.c.trim() : null
      bible[parsed.key] = {
        categoryId,
        updatedAt: toEpochMillis(rec.t),
      }
    }
  }

  const devo: Record<string, number> = {}
  if (obj.devo && typeof obj.devo === 'object' && !Array.isArray(obj.devo)) {
    for (const [rawKey, val] of Object.entries(obj.devo as Record<string, unknown>)) {
      const parsed = parseDevoHighlightKey(rawKey)
      if (!parsed) continue
      devo[parsed.key] = toEpochMillis(val)
    }
  }

  return { categories, bible, devo }
}

function serializeLocalState(state: HighlightsStoreState): Record<string, unknown> {
  const cats: Record<string, { n: string; c: HighlightColorKey }> = {}
  for (const cat of state.categories) {
    cats[cat.id] = { n: cat.name, c: cat.color }
  }
  const bible: Record<string, { c?: string; t: number }> = {}
  for (const [key, rec] of Object.entries(state.bible)) {
    bible[key] = rec.categoryId
      ? { c: rec.categoryId, t: Math.floor(rec.updatedAt / 1000) }
      : { t: Math.floor(rec.updatedAt / 1000) }
  }
  const devo: Record<string, number> = {}
  for (const [key, ts] of Object.entries(state.devo)) {
    devo[key] = Math.floor(ts / 1000)
  }
  return { cats, bible, devo }
}

function loadLocalHighlights(): HighlightsStoreState {
  if (typeof window === 'undefined') return EMPTY_STATE
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return EMPTY_STATE
    return normalizeHighlightsDoc(JSON.parse(raw))
  } catch {
    return EMPTY_STATE
  }
}

function saveLocalHighlights(state: HighlightsStoreState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(serializeLocalState(state)))
    window.dispatchEvent(new CustomEvent(LOCAL_UPDATED_EVENT))
  } catch {
    // Ignore storage quota errors
  }
}

function generateCategoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8)
  }
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

/**
 * Syncs compact Bible verse highlights, Spurgeon devotional sentence highlights,
 * and user-defined Scripture highlight categories via a single Firestore document
 * (`users/{uid}/study/highlights`) with localStorage fallback.
 */
export function useHighlights() {
  const { user, isPublicMode } = useAuth()
  const isLocalOnly = !db
  const [localState, setLocalState] = useState<HighlightsStoreState>(() =>
    isLocalOnly ? loadLocalHighlights() : EMPTY_STATE,
  )
  const [remoteState, setRemoteState] = useState<{
    uid: string
    data: HighlightsStoreState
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
    const refresh = () => setLocalState(loadLocalHighlights())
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
    const docRef = doc(db, 'users', uid, 'study', 'highlights')
    const unsub = onSnapshot(
      docRef,
      (snap) => {
        const data = snap.exists() ? normalizeHighlightsDoc(snap.data()) : EMPTY_STATE
        setRemoteState({ uid, data, error: null })
      },
      (err) => {
        console.error('Failed to sync highlights:', err)
        setRemoteState((prev) => ({
          uid,
          data: prev?.uid === uid ? prev.data : EMPTY_STATE,
          error: 'Could not load highlights. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user, isPublicMode])

  const state = isPublicMode
    ? EMPTY_STATE
    : isLocalOnly
      ? localState
      : user && remoteState?.uid === user.uid
        ? remoteState.data
        : EMPTY_STATE

  const loading = Boolean(db && user && !isPublicMode) && remoteState?.uid !== user?.uid
  const error =
    !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  const categoryMap = useMemo(
    () => new Map(state.categories.map((cat) => [cat.id, cat])),
    [state.categories],
  )

  const bibleHighlightColorMap = useMemo(() => {
    const map = new Map<string, ResolvedHighlightColor>()
    for (const [key, rec] of Object.entries(state.bible)) {
      const cat = rec.categoryId ? categoryMap.get(rec.categoryId) : undefined
      map.set(key, cat ? cat.color : 'default')
    }
    return map
  }, [state.bible, categoryMap])

  const devoHighlightSet = useMemo(() => new Set(Object.keys(state.devo)), [state.devo])

  const applyOptimisticUpdate = useCallback(
    async (
      updater: (prev: HighlightsStoreState) => HighlightsStoreState,
      firestorePayload: Record<string, unknown>,
    ) => {
      if (isPublicMode) return
      if (isLocalOnly) {
        setLocalState((prev) => {
          const next = updater(prev)
          saveLocalHighlights(next)
          return next
        })
        return
      }
      if (!db || !user) return

      const uid = user.uid
      const previous = remoteStateRef.current?.uid === uid ? remoteStateRef.current : null
      setRemoteState((prev) => ({
        uid,
        data: updater(prev?.uid === uid ? prev.data : EMPTY_STATE),
        error: null,
      }))

      try {
        await awaitFirestoreWrite(
          setDoc(doc(db, 'users', uid, 'study', 'highlights'), firestorePayload, { merge: true }),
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

  const setBibleHighlights = useCallback(
    async (keys: string[], categoryId: string | null) => {
      const normalizedKeys = keys
        .map((k) => parseBibleHighlightKey(k)?.key)
        .filter((k): k is string => Boolean(k))
      if (normalizedKeys.length === 0) return

      const tsSec = nowEpochSeconds()
      const tsMs = tsSec * 1000
      const biblePatch: Record<string, { c: string | FieldValue; t: number }> = {}
      for (const key of normalizedKeys) {
        biblePatch[key] = {
          c: categoryId ?? deleteField(),
          t: tsSec,
        }
      }

      await applyOptimisticUpdate(
        (prev) => {
          const nextBible = { ...prev.bible }
          for (const key of normalizedKeys) {
            nextBible[key] = { categoryId, updatedAt: tsMs }
          }
          return { ...prev, bible: nextBible }
        },
        { bible: biblePatch },
      )
    },
    [applyOptimisticUpdate],
  )

  const removeBibleHighlights = useCallback(
    async (keys: string[]) => {
      const normalizedKeys = keys
        .map((k) => parseBibleHighlightKey(k)?.key)
        .filter((k): k is string => Boolean(k))
      if (normalizedKeys.length === 0) return

      const biblePatch: Record<string, FieldValue> = {}
      for (const key of normalizedKeys) {
        biblePatch[key] = deleteField()
      }

      await applyOptimisticUpdate(
        (prev) => {
          const nextBible = { ...prev.bible }
          for (const key of normalizedKeys) {
            delete nextBible[key]
          }
          return { ...prev, bible: nextBible }
        },
        { bible: biblePatch },
      )
    },
    [applyOptimisticUpdate],
  )

  const setDevoHighlights = useCallback(
    async (keys: string[]) => {
      const normalizedKeys = keys
        .map((k) => parseDevoHighlightKey(k)?.key)
        .filter((k): k is string => Boolean(k))
      if (normalizedKeys.length === 0) return

      const tsSec = nowEpochSeconds()
      const tsMs = tsSec * 1000
      const devoPatch: Record<string, number> = {}
      for (const key of normalizedKeys) {
        devoPatch[key] = tsSec
      }

      await applyOptimisticUpdate(
        (prev) => {
          const nextDevo = { ...prev.devo }
          for (const key of normalizedKeys) {
            nextDevo[key] = tsMs
          }
          return { ...prev, devo: nextDevo }
        },
        { devo: devoPatch },
      )
    },
    [applyOptimisticUpdate],
  )

  const removeDevoHighlights = useCallback(
    async (keys: string[]) => {
      const normalizedKeys = keys
        .map((k) => parseDevoHighlightKey(k)?.key)
        .filter((k): k is string => Boolean(k))
      if (normalizedKeys.length === 0) return

      const devoPatch: Record<string, FieldValue> = {}
      for (const key of normalizedKeys) {
        devoPatch[key] = deleteField()
      }

      await applyOptimisticUpdate(
        (prev) => {
          const nextDevo = { ...prev.devo }
          for (const key of normalizedKeys) {
            delete nextDevo[key]
          }
          return { ...prev, devo: nextDevo }
        },
        { devo: devoPatch },
      )
    },
    [applyOptimisticUpdate],
  )

  const createCategory = useCallback(
    async (name: string, color: HighlightColorKey): Promise<HighlightCategory> => {
      const cleanName = name.trim()
      if (!cleanName) {
        throw new Error('Category name is required')
      }
      const category: HighlightCategory = {
        id: generateCategoryId(),
        name: cleanName,
        color,
      }

      await applyOptimisticUpdate(
        (prev) => ({
          ...prev,
          categories: [...prev.categories, category].sort((a, b) => a.name.localeCompare(b.name)),
        }),
        { cats: { [category.id]: { n: cleanName, c: color } } },
      )

      return category
    },
    [applyOptimisticUpdate],
  )

  const updateCategory = useCallback(
    async (id: string, name: string, color: HighlightColorKey) => {
      const cleanName = name.trim()
      if (!id || !cleanName) return

      await applyOptimisticUpdate(
        (prev) => ({
          ...prev,
          categories: prev.categories
            .map((cat) => (cat.id === id ? { ...cat, name: cleanName, color } : cat))
            .sort((a, b) => a.name.localeCompare(b.name)),
        }),
        { cats: { [id]: { n: cleanName, c: color } } },
      )
    },
    [applyOptimisticUpdate],
  )

  const deleteCategory = useCallback(
    async (id: string) => {
      if (!id) return

      const biblePatch: Record<string, { c: FieldValue }> = {}
      for (const [key, rec] of Object.entries(state.bible)) {
        if (rec.categoryId === id) {
          biblePatch[key] = { c: deleteField() }
        }
      }

      const payload: Record<string, unknown> = {
        cats: { [id]: deleteField() },
      }
      if (Object.keys(biblePatch).length > 0) {
        payload.bible = biblePatch
      }

      await applyOptimisticUpdate((prev) => {
        const nextBible: Record<string, BibleHighlightRecord> = {}
        for (const [key, rec] of Object.entries(prev.bible)) {
          nextBible[key] = rec.categoryId === id ? { ...rec, categoryId: null } : rec
        }
        return {
          ...prev,
          categories: prev.categories.filter((cat) => cat.id !== id),
          bible: nextBible,
        }
      }, payload)
    },
    [applyOptimisticUpdate, state.bible],
  )

  return {
    categories: state.categories,
    categoryMap,
    bibleHighlights: state.bible,
    devoHighlights: state.devo,
    bibleHighlightColorMap,
    devoHighlightSet,
    loading,
    error,
    setBibleHighlights,
    removeBibleHighlights,
    setDevoHighlights,
    removeDevoHighlights,
    createCategory,
    updateCategory,
    deleteCategory,
  }
}
