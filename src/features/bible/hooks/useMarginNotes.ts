import { useCallback, useEffect, useState } from 'react'
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'
import { toMillis } from '@/lib/firestore'

export interface MarginNoteEntry {
  passageKey: string
  body: string
  updatedAt: number
}

const LOCAL_STORAGE_KEY = 'devo:margin_notes:v1'

function loadLocalMarginNotes(): Record<string, MarginNoteEntry> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Record<string, MarginNoteEntry> = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object') {
        const record = val as Partial<MarginNoteEntry>
        out[key] = {
          passageKey: String(record.passageKey ?? key),
          body: String(record.body ?? ''),
          updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : Date.now(),
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

function saveLocalMarginNotes(entries: Record<string, MarginNoteEntry>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Ignore storage quota errors
  }
}

export function useMarginNotes(passageKey: string) {
  const { user } = useAuth()
  const isLocalOnly = !db
  const [localEntries, setLocalEntries] = useState<Record<string, MarginNoteEntry>>(() =>
    isLocalOnly ? loadLocalMarginNotes() : {},
  )
  const [remoteState, setRemoteState] = useState<{
    scopeKey: string
    entry: MarginNoteEntry | null
    error: string | null
  } | null>(null)

  const scopeKey = user ? `${user.uid}:${passageKey}` : ''

  useEffect(() => {
    if (!db || !user || !passageKey) return

    const noteRef = doc(db, 'users', user.uid, 'marginNotes', passageKey)
    const unsub = onSnapshot(
      noteRef,
      (snap) => {
        if (!snap.exists()) {
          setRemoteState({ scopeKey, entry: null, error: null })
          return
        }
        const data = snap.data()
        setRemoteState({
          scopeKey,
          entry: {
            passageKey: String(data.passageKey ?? passageKey),
            body: String(data.body ?? ''),
            updatedAt: toMillis(data.updatedAt),
          },
          error: null,
        })
      },
      (err) => {
        console.error('Failed to sync margin note:', err)
        setRemoteState((prev) => ({
          scopeKey,
          entry: prev?.scopeKey === scopeKey ? prev.entry : null,
          error: 'Could not sync margin note. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user, passageKey, scopeKey])

  const currentEntry = isLocalOnly
    ? (localEntries[passageKey] ?? null)
    : remoteState?.scopeKey === scopeKey
      ? remoteState.entry
      : null
  const loading = Boolean(db && user && passageKey) && remoteState?.scopeKey !== scopeKey
  const syncError =
    !isLocalOnly && remoteState?.scopeKey === scopeKey ? remoteState.error : null

  const saveMarginNote = useCallback(
    async (targetPassageKey: string, body: string) => {
      const cleanBody = body.trim()

      if (!cleanBody) {
        if (isLocalOnly) {
          setLocalEntries((prev) => {
            const next = { ...prev }
            delete next[targetPassageKey]
            saveLocalMarginNotes(next)
            return next
          })
          return
        }
        if (!db || !user) return

        const targetScope = `${user.uid}:${targetPassageKey}`
        setRemoteState((prev) =>
          prev?.scopeKey === targetScope ? { scopeKey: targetScope, entry: null, error: null } : prev,
        )
        await deleteDoc(doc(db, 'users', user.uid, 'marginNotes', targetPassageKey))
        return
      }

      const nextEntry: MarginNoteEntry = {
        passageKey: targetPassageKey,
        body: cleanBody,
        updatedAt: Date.now(),
      }

      if (isLocalOnly) {
        setLocalEntries((prev) => {
          const next = { ...prev, [targetPassageKey]: nextEntry }
          saveLocalMarginNotes(next)
          return next
        })
        return
      }
      if (!db || !user) return

      const targetScope = `${user.uid}:${targetPassageKey}`
      setRemoteState((prev) =>
        prev?.scopeKey === targetScope
          ? { scopeKey: targetScope, entry: nextEntry, error: null }
          : prev,
      )

      await setDoc(
        doc(db, 'users', user.uid, 'marginNotes', targetPassageKey),
        {
          passageKey: targetPassageKey,
          body: cleanBody,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    },
    [isLocalOnly, user],
  )

  return {
    noteBody: currentEntry?.body ?? '',
    loading,
    syncError,
    saveMarginNote,
  }
}
