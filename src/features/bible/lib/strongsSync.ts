import {
  DEFAULT_OFFLINE_TRANSLATION,
  estimateOfflineStorage,
  isIndexedDbAvailable,
  type OfflineTranslationMeta,
} from '@/features/bible/lib/offlineBibleDb'
import type {
  StrongsWorkerRequest,
  StrongsWorkerResponse,
} from '@/features/bible/workers/strongsWorker'
import { queryClient } from '@/lib/queryClient'

const OFFLINE_BIBLE_META_QUERY_KEY = ['offline-bible-meta', DEFAULT_OFFLINE_TRANSLATION] as const

export interface StrongsSyncState {
  phase: 'idle' | 'downloading' | 'indexing' | 'clearing'
  progress: number | null
  loadedBytes: number
  totalBytes: number | null
  completedBooks: number
  totalBooks: number
  error: string | null
}

const INITIAL_STATE: StrongsSyncState = {
  phase: 'idle',
  progress: null,
  loadedBytes: 0,
  totalBytes: null,
  completedBooks: 0,
  totalBooks: 66,
  error: null,
}

let state: StrongsSyncState = INITIAL_STATE
let worker: Worker | null = null
const listeners = new Set<() => void>()

function setState(patch: Partial<StrongsSyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

function terminateWorker(): void {
  if (worker) {
    worker.terminate()
    worker = null
  }
}

function ensureWorker(): Worker {
  if (worker) return worker
  const instance = new Worker(
    new URL('../workers/strongsWorker.ts', import.meta.url),
    { type: 'module' },
  )

  instance.addEventListener('message', (event: MessageEvent<StrongsWorkerResponse>) => {
    const msg = event.data

    if (msg.type === 'progress') {
      setState({
        phase: msg.phase,
        progress: msg.progress,
        loadedBytes: msg.loadedBytes ?? state.loadedBytes,
        totalBytes: msg.totalBytes ?? state.totalBytes,
        completedBooks: msg.completedBooks ?? state.completedBooks,
        totalBooks: msg.totalBooks ?? state.totalBooks,
        error: null,
      })
      return
    }

    if (msg.type === 'done') {
      terminateWorker()
      setState(INITIAL_STATE)
      queryClient.setQueryData<OfflineTranslationMeta>(OFFLINE_BIBLE_META_QUERY_KEY, msg.meta)
      void queryClient.invalidateQueries({ queryKey: ['bible-search'] })
      return
    }

    if (msg.type === 'cancelled') {
      terminateWorker()
      setState(INITIAL_STATE)
      void queryClient.invalidateQueries({ queryKey: OFFLINE_BIBLE_META_QUERY_KEY })
      return
    }

    if (msg.type === 'error') {
      terminateWorker()
      setState({
        ...INITIAL_STATE,
        error: msg.message,
      })
    }
  })

  instance.addEventListener('error', (event) => {
    terminateWorker()
    setState({
      ...INITIAL_STATE,
      error: event.message || 'Strong’s Concordance worker failed unexpectedly.',
    })
  })

  worker = instance
  return instance
}

export function getStrongsSyncState(): StrongsSyncState {
  return state
}

export function subscribeStrongsSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isStrongsSupported(): boolean {
  return isIndexedDbAvailable() && typeof Worker !== 'undefined'
}

export function resetStrongsSyncState(): void {
  terminateWorker()
  setState(INITIAL_STATE)
}

/** Downloads and indexes the optional BSB Strong's Concordance & Hebrew/Greek lexicon. */
export async function startStrongsDownload(): Promise<void> {
  if (state.phase !== 'idle') return

  if (!isStrongsSupported()) {
    setState({
      ...INITIAL_STATE,
      error: 'Strong’s Concordance requires IndexedDB and Web Workers.',
    })
    return
  }

  try {
    const estimate = await estimateOfflineStorage()
    if (estimate && estimate.quotaBytes - estimate.usageBytes < 20 * 1024 * 1024) {
      setState({
        ...INITIAL_STATE,
        error: 'Not enough free browser storage for Strong’s Concordance (~20 MB needed).',
      })
      return
    }
  } catch {
    // Proceed even if storage estimate fails
  }

  setState({
    ...INITIAL_STATE,
    phase: 'downloading',
    progress: 0,
  })

  const instance = ensureWorker()
  const request: StrongsWorkerRequest = {
    type: 'download',
    translationId: DEFAULT_OFFLINE_TRANSLATION,
  }
  instance.postMessage(request)
}

/** Cancels an active Strong's Concordance download/indexing operation. */
export function cancelStrongsDownload(): void {
  if (worker) {
    const request: StrongsWorkerRequest = { type: 'cancel' }
    worker.postMessage(request)
  } else {
    setState(INITIAL_STATE)
  }
}

/** Removes Strong's lexicon entries and verse codes without touching Offline Bible text. */
export function removeStrongsData(): void {
  if (state.phase !== 'idle') return
  setState({
    ...INITIAL_STATE,
    phase: 'clearing',
    progress: 0,
  })

  const instance = ensureWorker()
  const request: StrongsWorkerRequest = {
    type: 'remove',
    translationId: DEFAULT_OFFLINE_TRANSLATION,
  }
  instance.postMessage(request)
}
