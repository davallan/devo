import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteField, doc, onSnapshot, setDoc, type FieldValue } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import {
  type BibleHighlightRecord,
  type HighlightTag,
  normalizeTagIds,
  parseBibleHighlightKey,
} from '@/features/bible/lib/highlights'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

interface LegacyStoredCategory {
  n?: unknown
}

interface StoredBibleHighlight {
  g?: unknown
  /** Legacy single category ID field from before multi-tag highlights. */
  c?: unknown
  t?: unknown
}

interface HighlightsStoreState {
  tags: HighlightTag[]
  bible: Record<string, BibleHighlightRecord>
}

const EMPTY_STATE: HighlightsStoreState = {
  tags: [],
  bible: {},
}

const LOCAL_STORAGE_KEY = 'devo:highlights:v1'
const LOCAL_UPDATED_EVENT = 'devo:highlights-updated'

function toEpochMillis(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return Date.now()
  return raw < 10_000_000_000 ? raw * 1000 : raw
}

function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function normalizeHighlightsDoc(raw: unknown): HighlightsStoreState {
  if (!raw || typeof raw !== 'object') return EMPTY_STATE
  const obj = raw as Record<string, unknown>

  const tagsById = new Map<string, HighlightTag>()

  // Backward-compatible read of legacy `cats` definitions as tags.
  if (obj.cats && typeof obj.cats === 'object' && !Array.isArray(obj.cats)) {
    for (const [id, val] of Object.entries(obj.cats as Record<string, unknown>)) {
      if (!id || !val || typeof val !== 'object') continue
      const rec = val as LegacyStoredCategory
      const name = typeof rec.n === 'string' ? rec.n.trim() : ''
      if (!name) continue
      tagsById.set(id, { id, name })
    }
  }

  // Current compact `tags` map: `{ [id]: name }`.
  if (obj.tags && typeof obj.tags === 'object' && !Array.isArray(obj.tags)) {
    for (const [id, val] of Object.entries(obj.tags as Record<string, unknown>)) {
      if (!id || typeof val !== 'string') continue
      const name = val.trim()
      if (!name) continue
      tagsById.set(id, { id, name })
    }
  }

  const tags = Array.from(tagsById.values()).sort((a, b) => a.name.localeCompare(b.name))

  const bible: Record<string, BibleHighlightRecord> = {}
  if (obj.bible && typeof obj.bible === 'object' && !Array.isArray(obj.bible)) {
    for (const [rawKey, val] of Object.entries(obj.bible as Record<string, unknown>)) {
      const parsed = parseBibleHighlightKey(rawKey)
      if (!parsed || !val || typeof val !== 'object') continue
      const rec = val as StoredBibleHighlight

      let rawTagIds: string[] = []
      if (Array.isArray(rec.g)) {
        rawTagIds = rec.g.filter((item): item is string => typeof item === 'string')
      } else if (typeof rec.c === 'string' && rec.c.trim()) {
        rawTagIds = [rec.c.trim()]
      }

      bible[parsed.key] = {
        tagIds: normalizeTagIds(rawTagIds),
        updatedAt: toEpochMillis(rec.t),
      }
    }
  }

  return { tags, bible }
}

function serializeLocalState(state: HighlightsStoreState): Record<string, unknown> {
  const tags: Record<string, string> = {}
  for (const tag of state.tags) {
    tags[tag.id] = tag.name
  }
  const bible: Record<string, { g?: string[]; t: number }> = {}
  for (const [key, rec] of Object.entries(state.bible)) {
    const t = Math.floor(rec.updatedAt / 1000)
    bible[key] = rec.tagIds.length > 0 ? { g: rec.tagIds, t } : { t }
  }
  return { tags, bible }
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

function generateTagId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8)
  }
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

/**
 * Syncs compact Scripture verse highlights and multi-select verse tags
 * via a single Firestore document (`users/{uid}/study/highlights`) with localStorage fallback.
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

  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  const loading = Boolean(db && user && !isPublicMode) && remoteState?.uid !== user?.uid
  const error =
    !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  const tagMap = useMemo(
    () => new Map(state.tags.map((tag) => [tag.id, tag])),
    [state.tags],
  )

  const highlightedVerseSet = useMemo(() => new Set(Object.keys(state.bible)), [state.bible])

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

  const writeBibleEntries = useCallback(
    async (
      entries: Array<{ key: string; tagIds: string[]; updatedAtMs?: number }>,
    ) => {
      if (entries.length === 0) return

      const currentBible = stateRef.current.bible
      const fallbackNowSec = nowEpochSeconds()
      const resolved: Array<{ key: string; tagIds: string[]; tsSec: number }> = []
      const biblePatch: Record<
        string,
        { g: string[] | FieldValue; c: FieldValue; t: number }
      > = {}

      for (const entry of entries) {
        const parsed = parseBibleHighlightKey(entry.key)
        if (!parsed) continue
        const existingMs = currentBible[parsed.key]?.updatedAt
        const tsSec =
          entry.updatedAtMs !== undefined
            ? Math.floor(entry.updatedAtMs / 1000)
            : existingMs !== undefined
              ? Math.floor(existingMs / 1000)
              : fallbackNowSec
        const cleanTags = normalizeTagIds(entry.tagIds)
        resolved.push({ key: parsed.key, tagIds: cleanTags, tsSec })
        biblePatch[parsed.key] = {
          g: cleanTags.length > 0 ? cleanTags : deleteField(),
          c: deleteField(),
          t: tsSec,
        }
      }

      if (resolved.length === 0) return

      await applyOptimisticUpdate(
        (prev) => {
          const nextBible = { ...prev.bible }
          for (const item of resolved) {
            nextBible[item.key] = {
              tagIds: item.tagIds,
              updatedAt: item.tsSec * 1000,
            }
          }
          return { ...prev, bible: nextBible }
        },
        { bible: biblePatch },
      )
    },
    [applyOptimisticUpdate],
  )

  /**
   * Highlights the specified verses. When `tagIds` is omitted, preserves any existing tags
   * on already-highlighted verses; preserves original creation timestamps.
   */
  const highlightVerses = useCallback(
    async (
      keys: string[],
      options?: { tagIds?: string[]; timestampsMs?: ReadonlyMap<string, number> },
    ) => {
      const currentBible = stateRef.current.bible
      const entries = keys.map((key) => {
        const normalized = parseBibleHighlightKey(key)?.key ?? key
        const existingTags = currentBible[normalized]?.tagIds ?? []
        return {
          key: normalized,
          tagIds: options?.tagIds !== undefined ? options.tagIds : existingTags,
          updatedAtMs: options?.timestampsMs?.get(normalized),
        }
      })
      await writeBibleEntries(entries)
    },
    [writeBibleEntries],
  )

  /** Sets the exact tag list on the specified verses (highlighting any unhighlighted verses). */
  const setVersesTags = useCallback(
    async (keys: string[], tagIds: string[]) => {
      const cleanTags = normalizeTagIds(tagIds)
      await writeBibleEntries(keys.map((key) => ({ key, tagIds: cleanTags })))
    },
    [writeBibleEntries],
  )

  /**
   * Toggles a single tag across the selected verses:
   * - If every selected verse is already highlighted with `tagId`, removes `tagId` (keeping the highlight).
   * - Otherwise adds `tagId` to all selected verses (highlighting any unhighlighted ones).
   * Returns `true` if the tag was added, `false` if removed.
   */
  const toggleTagOnVerses = useCallback(
    async (keys: string[], tagId: string): Promise<boolean> => {
      const normalizedKeys = keys
        .map((k) => parseBibleHighlightKey(k)?.key)
        .filter((k): k is string => Boolean(k))
      if (normalizedKeys.length === 0 || !tagId) return false

      const currentBible = stateRef.current.bible
      const allHaveTag = normalizedKeys.every(
        (key) => currentBible[key]?.tagIds.includes(tagId) ?? false,
      )

      const entries = normalizedKeys.map((key) => {
        const existing = currentBible[key]?.tagIds ?? []
        const nextTags = allHaveTag
          ? existing.filter((id) => id !== tagId)
          : normalizeTagIds([...existing, tagId])
        return { key, tagIds: nextTags }
      })

      await writeBibleEntries(entries)
      return !allHaveTag
    },
    [writeBibleEntries],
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

  const createTag = useCallback(
    async (name: string): Promise<HighlightTag> => {
      const cleanName = name.trim()
      if (!cleanName) {
        throw new Error('Tag name is required')
      }

      const existing = stateRef.current.tags.find(
        (t) => t.name.toLowerCase() === cleanName.toLowerCase(),
      )
      if (existing) {
        return existing
      }

      const tag: HighlightTag = {
        id: generateTagId(),
        name: cleanName,
      }

      await applyOptimisticUpdate(
        (prev) => ({
          ...prev,
          tags: [...prev.tags, tag].sort((a, b) => a.name.localeCompare(b.name)),
        }),
        { tags: { [tag.id]: cleanName } },
      )

      return tag
    },
    [applyOptimisticUpdate],
  )

  const renameTag = useCallback(
    async (id: string, name: string) => {
      const cleanName = name.trim()
      if (!id || !cleanName) return

      await applyOptimisticUpdate(
        (prev) => ({
          ...prev,
          tags: prev.tags
            .map((tag) => (tag.id === id ? { ...tag, name: cleanName } : tag))
            .sort((a, b) => a.name.localeCompare(b.name)),
        }),
        {
          tags: { [id]: cleanName },
          cats: { [id]: deleteField() },
        },
      )
    },
    [applyOptimisticUpdate],
  )

  const deleteTag = useCallback(
    async (id: string) => {
      if (!id) return

      const biblePatch: Record<string, { g: string[] | FieldValue; c: FieldValue }> = {}
      for (const [key, rec] of Object.entries(stateRef.current.bible)) {
        if (rec.tagIds.includes(id)) {
          const remaining = rec.tagIds.filter((tagId) => tagId !== id)
          biblePatch[key] = {
            g: remaining.length > 0 ? remaining : deleteField(),
            c: deleteField(),
          }
        }
      }

      const payload: Record<string, unknown> = {
        tags: { [id]: deleteField() },
        cats: { [id]: deleteField() },
      }
      if (Object.keys(biblePatch).length > 0) {
        payload.bible = biblePatch
      }

      await applyOptimisticUpdate((prev) => {
        const nextBible: Record<string, BibleHighlightRecord> = {}
        for (const [key, rec] of Object.entries(prev.bible)) {
          nextBible[key] = rec.tagIds.includes(id)
            ? { ...rec, tagIds: rec.tagIds.filter((tagId) => tagId !== id) }
            : rec
        }
        return {
          ...prev,
          tags: prev.tags.filter((tag) => tag.id !== id),
          bible: nextBible,
        }
      }, payload)
    },
    [applyOptimisticUpdate],
  )

  return {
    tags: state.tags,
    tagMap,
    bibleHighlights: state.bible,
    highlightedVerseSet,
    loading,
    error,
    highlightVerses,
    setVersesTags,
    toggleTagOnVerses,
    removeBibleHighlights,
    createTag,
    renameTag,
    deleteTag,
  }
}
