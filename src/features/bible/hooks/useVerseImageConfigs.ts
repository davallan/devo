import { useCallback, useEffect, useRef, useState } from 'react'
import {
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type FieldValue,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import {
  clearLocalSavedVerseImageConfigs,
  deleteVerseImageConfig,
  generateVerseImageConfigId,
  isSameVerseImageConfig,
  loadSavedVerseImageConfigs,
  MAX_SAVED_VERSE_IMAGE_CONFIGS,
  normalizeSavedVerseImageConfig,
  SAVED_VERSE_IMAGE_CONFIGS_KEY,
  saveVerseImageConfig,
  serializeVerseImageConfigForStorage,
  VERSE_IMAGE_CONFIGS_UPDATED_EVENT,
  type SavedVerseImageConfig,
  type StoredVerseImageConfig,
  type VerseImageConfig,
} from '@/features/bible/lib/verseImageConfig'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

function normalizeConfigsMap(raw: unknown): SavedVerseImageConfig[] {
  if (!raw || typeof raw !== 'object') return []
  const out: SavedVerseImageConfig[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const rec = item as { id?: unknown }
      if (typeof rec.id !== 'string' || !rec.id) continue
      const normalized = normalizeSavedVerseImageConfig(rec.id, item)
      if (normalized) out.push(normalized)
    }
  } else {
    for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
      if (!id) continue
      const normalized = normalizeSavedVerseImageConfig(id, val)
      if (normalized) out.push(normalized)
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SAVED_VERSE_IMAGE_CONFIGS)
}

/**
 * Syncs lightweight Verse Image generation configurations (never rendered images)
 * via a single Firestore document (`users/{uid}/study/verseImageConfigs`) when signed in,
 * with automatic localStorage fallback for guest or local-only sessions.
 */
export function useVerseImageConfigs() {
  const { user, isPublicMode } = useAuth()
  const isSynced = Boolean(db && user && !isPublicMode)

  const [localItems, setLocalItems] = useState<SavedVerseImageConfig[]>(() =>
    !isSynced ? loadSavedVerseImageConfigs() : [],
  )
  const [remoteState, setRemoteState] = useState<{
    uid: string
    items: SavedVerseImageConfig[]
    error: string | null
  } | null>(null)

  const remoteStateRef = useRef(remoteState)
  const activeUidRef = useRef(user?.uid ?? null)
  const migratedUidRef = useRef<string | null>(null)

  useEffect(() => {
    remoteStateRef.current = remoteState
  }, [remoteState])

  useEffect(() => {
    activeUidRef.current = user?.uid ?? null
  }, [user])

  // Keep localStorage-backed state synced across tabs when not synced to Firestore
  useEffect(() => {
    if (isSynced) return
    const refresh = () => setLocalItems(loadSavedVerseImageConfigs())
    const rafId = window.requestAnimationFrame(refresh)
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVED_VERSE_IMAGE_CONFIGS_KEY || e.key === null) refresh()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(VERSE_IMAGE_CONFIGS_UPDATED_EVENT, refresh)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(VERSE_IMAGE_CONFIGS_UPDATED_EVENT, refresh)
    }
  }, [isSynced])

  // Real-time Firestore sync when signed in
  useEffect(() => {
    if (!db || !user || isPublicMode) return

    const firestore = db
    const uid = user.uid
    const docRef = doc(firestore, 'users', uid, 'study', 'verseImageConfigs')

    const unsub = onSnapshot(
      docRef,
      (snap) => {
        const remoteItems = snap.exists() ? normalizeConfigsMap(snap.data().items) : []
        setRemoteState({ uid, items: remoteItems, error: null })

        // One-time migration of any pre-existing local configs once server state is confirmed
        if (!snap.metadata.fromCache && migratedUidRef.current !== uid) {
          migratedUidRef.current = uid
          const legacyLocal = loadSavedVerseImageConfigs()
          if (legacyLocal.length > 0) {
            const toMigrate = legacyLocal.filter(
              (localItem) =>
                !remoteItems.some((remoteItem) => isSameVerseImageConfig(remoteItem, localItem)),
            )
            if (toMigrate.length > 0) {
              const combined = [...remoteItems, ...toMigrate]
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, MAX_SAVED_VERSE_IMAGE_CONFIGS)
              const combinedIds = new Set(combined.map((item) => item.id))
              const itemsPatch: Record<string, StoredVerseImageConfig | FieldValue> = {}

              for (const item of toMigrate) {
                if (combinedIds.has(item.id)) {
                  itemsPatch[item.id] = serializeVerseImageConfigForStorage(item, item.createdAt)
                }
              }
              for (const item of remoteItems) {
                if (!combinedIds.has(item.id)) {
                  itemsPatch[item.id] = deleteField()
                }
              }

              if (Object.keys(itemsPatch).length > 0) {
                void setDoc(
                  docRef,
                  { items: itemsPatch, updatedAt: serverTimestamp() },
                  { merge: true },
                )
                  .then(() => {
                    clearLocalSavedVerseImageConfigs()
                  })
                  .catch((err) => {
                    console.error('Failed to migrate local verse image configs:', err)
                    if (migratedUidRef.current === uid) {
                      migratedUidRef.current = null
                    }
                  })
              } else {
                clearLocalSavedVerseImageConfigs()
              }
            } else {
              clearLocalSavedVerseImageConfigs()
            }
          }
        }
      },
      (err) => {
        console.error('Failed to sync verse image configs:', err)
        setRemoteState((prev) => ({
          uid,
          items: prev?.uid === uid ? prev.items : [],
          error: 'Could not load saved configurations. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user, isPublicMode])

  const savedConfigs = isSynced
    ? user && remoteState?.uid === user.uid
      ? remoteState.items
      : []
    : localItems

  const loading = isSynced && remoteState?.uid !== user?.uid
  const error = isSynced && user && remoteState?.uid === user.uid ? remoteState.error : null

  const saveConfig = useCallback(
    async (config: VerseImageConfig): Promise<void> => {
      const trimmedText = config.text.trim()
      if (!trimmedText) return

      if (!isSynced) {
        setLocalItems(saveVerseImageConfig(config))
        return
      }
      if (!db || !user) return

      const uid = user.uid
      const now = Date.now()
      const normalized: VerseImageConfig = {
        ...config,
        text: trimmedText,
        reference: config.reference.trim(),
      }

      const previous = remoteStateRef.current?.uid === uid ? remoteStateRef.current : null
      const currentItems = previous?.items ?? []

      const duplicates = currentItems.filter((item) => isSameVerseImageConfig(item, normalized))
      const entryId = duplicates[0]?.id ?? generateVerseImageConfigId()
      const entry: SavedVerseImageConfig = {
        ...normalized,
        id: entryId,
        createdAt: now,
      }

      const remaining = currentItems.filter((item) => !isSameVerseImageConfig(item, normalized))
      const nextAll = [entry, ...remaining]
      const nextItems = nextAll.slice(0, MAX_SAVED_VERSE_IMAGE_CONFIGS)
      const prunedItems = nextAll.slice(MAX_SAVED_VERSE_IMAGE_CONFIGS)

      const itemsPatch: Record<string, StoredVerseImageConfig | FieldValue> = {
        [entryId]: serializeVerseImageConfigForStorage(normalized, now),
      }
      for (const dup of duplicates.slice(1)) {
        itemsPatch[dup.id] = deleteField()
      }
      for (const pruned of prunedItems) {
        itemsPatch[pruned.id] = deleteField()
      }

      setRemoteState({ uid, items: nextItems, error: null })

      try {
        await awaitFirestoreWrite(
          setDoc(
            doc(db, 'users', uid, 'study', 'verseImageConfigs'),
            { items: itemsPatch, updatedAt: serverTimestamp() },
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
    [isSynced, user],
  )

  const deleteConfig = useCallback(
    async (id: string): Promise<void> => {
      if (!id) return

      if (!isSynced) {
        setLocalItems(deleteVerseImageConfig(id))
        return
      }
      if (!db || !user) return

      const uid = user.uid
      const previous = remoteStateRef.current?.uid === uid ? remoteStateRef.current : null
      setRemoteState((prev) => ({
        uid,
        items: (prev?.uid === uid ? prev.items : []).filter((item) => item.id !== id),
        error: null,
      }))

      try {
        await awaitFirestoreWrite(
          setDoc(
            doc(db, 'users', uid, 'study', 'verseImageConfigs'),
            {
              items: { [id]: deleteField() },
              updatedAt: serverTimestamp(),
            },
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
    [isSynced, user],
  )

  return {
    savedConfigs,
    loading,
    error,
    isSynced,
    saveConfig,
    deleteConfig,
  }
}
