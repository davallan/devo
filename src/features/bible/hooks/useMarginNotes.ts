import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { BIBLE_BOOKS, type BibleBook, getBibleBook } from '@/features/bible/data/bibleBooks'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite, toMillis } from '@/lib/firestore'

export interface MarginNoteEntry {
  passageKey: string
  body: string
  updatedAt: number
}

export interface MarginNoteListItem extends MarginNoteEntry {
  book: BibleBook | null
  chapter: number | null
  title: string
  canonicalOrder: number
}

const LOCAL_STORAGE_KEY = 'devo:margin_notes:v1'
const LOCAL_UPDATED_EVENT = 'devo:margin-notes-updated'
const BOOK_INDEX_BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.bookId, index]))

export function parseMarginPassageKey(
  passageKey: string,
): { book: BibleBook; chapter: number } | null {
  const [rawBookId, rawChapter] = passageKey.split(':')
  const book = getBibleBook(rawBookId)
  if (!book) return null
  const chapter = Number.parseInt(rawChapter ?? '', 10)
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) return null
  return { book, chapter }
}

function toMarginNoteListItem(entry: MarginNoteEntry): MarginNoteListItem {
  const parsed = parseMarginPassageKey(entry.passageKey)
  if (!parsed) {
    return {
      ...entry,
      book: null,
      chapter: null,
      title: entry.passageKey,
      canonicalOrder: Number.MAX_SAFE_INTEGER,
    }
  }
  const bookIndex = BOOK_INDEX_BY_ID.get(parsed.book.bookId) ?? Number.MAX_SAFE_INTEGER
  return {
    ...entry,
    book: parsed.book,
    chapter: parsed.chapter,
    title: `${parsed.book.name} ${parsed.chapter}`,
    canonicalOrder: bookIndex * 1000 + parsed.chapter,
  }
}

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
    window.dispatchEvent(new CustomEvent(LOCAL_UPDATED_EVENT))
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
  const remoteStateRef = useRef(remoteState)
  const activeScopeRef = useRef(scopeKey)
  useEffect(() => {
    remoteStateRef.current = remoteState
  }, [remoteState])
  useEffect(() => {
    activeScopeRef.current = scopeKey
  }, [scopeKey])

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
        const previousState =
          remoteStateRef.current?.scopeKey === targetScope ? remoteStateRef.current : null
        setRemoteState((prev) =>
          prev?.scopeKey === targetScope ? { scopeKey: targetScope, entry: null, error: null } : prev,
        )
        try {
          await awaitFirestoreWrite(
            deleteDoc(doc(db, 'users', user.uid, 'marginNotes', targetPassageKey)),
          )
        } catch (err) {
          if (activeScopeRef.current === targetScope && previousState) {
            setRemoteState(previousState)
          }
          throw err
        }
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
      const previousState =
        remoteStateRef.current?.scopeKey === targetScope ? remoteStateRef.current : null
      setRemoteState((prev) =>
        prev?.scopeKey === targetScope
          ? { scopeKey: targetScope, entry: nextEntry, error: null }
          : prev,
      )

      try {
        await awaitFirestoreWrite(
          setDoc(
            doc(db, 'users', user.uid, 'marginNotes', targetPassageKey),
            {
              passageKey: targetPassageKey,
              body: cleanBody,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ),
        )
      } catch (err) {
        if (activeScopeRef.current === targetScope && previousState) {
          setRemoteState(previousState)
        }
        throw err
      }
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

function readLocalMarginNoteList(): MarginNoteEntry[] {
  return Object.values(loadLocalMarginNotes())
    .filter((entry) => entry.body.trim().length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Lists all non-empty saved margin notes for browsing and searching. */
export function useMarginNotesList() {
  const { user } = useAuth()
  const isLocalOnly = !db

  const [localNotes, setLocalNotes] = useState<MarginNoteEntry[]>(() =>
    isLocalOnly ? readLocalMarginNoteList() : [],
  )

  useEffect(() => {
    if (!isLocalOnly) return
    const refresh = () => setLocalNotes(readLocalMarginNoteList())
    const rafId = window.requestAnimationFrame(refresh)
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STORAGE_KEY || e.key === null) {
        refresh()
      }
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(LOCAL_UPDATED_EVENT, refresh)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(LOCAL_UPDATED_EVENT, refresh)
    }
  }, [isLocalOnly])

  const [remoteState, setRemoteState] = useState<{
    uid: string
    notes: MarginNoteEntry[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!db || !user) return

    const uid = user.uid
    const q = query(
      collection(db, 'users', uid, 'marginNotes'),
      orderBy('updatedAt', 'desc'),
    )

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const notes: MarginNoteEntry[] = []
        for (const d of snapshot.docs) {
          const data = d.data()
          const body = String(data.body ?? '')
          if (!body.trim()) continue
          notes.push({
            passageKey: String(data.passageKey ?? d.id),
            body,
            updatedAt: toMillis(data.updatedAt),
          })
        }
        notes.sort((a, b) => b.updatedAt - a.updatedAt)
        setRemoteState({ uid, notes, error: null })
      },
      (err) => {
        console.error('Failed to load margin notes:', err)
        setRemoteState((prev) => ({
          uid,
          notes: prev?.uid === uid ? prev.notes : [],
          error: 'Could not load margin notes. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user])

  const rawNotes = useMemo(
    () =>
      isLocalOnly
        ? localNotes
        : user && remoteState?.uid === user.uid
          ? remoteState.notes
          : [],
    [isLocalOnly, localNotes, user, remoteState],
  )

  const notes = useMemo(() => rawNotes.map(toMarginNoteListItem), [rawNotes])
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid
  const error = !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  return { notes, loading, error }
}
