import {
  clearOfflineBibleData,
  DEFAULT_OFFLINE_TRANSLATION,
  estimateOfflineStorage,
  isIndexedDbAvailable,
  type OfflineTranslationMeta,
} from '@/features/bible/lib/offlineBibleDb'
import type {
  OfflineBibleWorkerRequest,
  OfflineBibleWorkerResponse,
} from '@/features/bible/workers/offlineBibleWorker'
import { queryClient } from '@/lib/queryClient'

export const OFFLINE_BIBLE_META_QUERY_KEY = ['offline-bible-meta', DEFAULT_OFFLINE_TRANSLATION] as const

export interface OfflineBibleSyncState {
  phase: 'idle' | 'downloading' | 'indexing' | 'clearing'
  loadedBytes: number
  totalBytes: number | null
  completedBooks: number
  totalBooks: number
  error: string | null
}

const INITIAL_SYNC_STATE: OfflineBibleSyncState = {
  phase: 'idle',
  loadedBytes: 0,
  totalBytes: null,
  completedBooks: 0,
  totalBooks: 66,
  error: null,
}

let state: OfflineBibleSyncState = INITIAL_SYNC_STATE
let activeWorker: Worker | null = null
const listeners = new Set<() => void>()

function setState(patch: Partial<OfflineBibleSyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

function cleanupWorker(): void {
  if (activeWorker) {
    activeWorker.terminate()
    activeWorker = null
  }
}

function invalidateOfflineQueries(meta?: OfflineTranslationMeta): void {
  if (meta) {
    queryClient.setQueryData(OFFLINE_BIBLE_META_QUERY_KEY, meta)
  } else {
    void queryClient.invalidateQueries({ queryKey: OFFLINE_BIBLE_META_QUERY_KEY })
  }
  void queryClient.invalidateQueries({ queryKey: ['bible-search'] })
}

export function getOfflineBibleSyncState(): OfflineBibleSyncState {
  return state
}

export function subscribeOfflineBibleSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Starts downloading and indexing the full BSB text in a background Web Worker. */
export async function startOfflineBibleDownload(): Promise<void> {
  if (state.phase === 'downloading' || state.phase === 'indexing' || state.phase === 'clearing') {
    return
  }

  if (!isIndexedDbAvailable() || typeof Worker === 'undefined') {
    setState({
      phase: 'idle',
      error: 'Offline Bible storage is not supported in this browser.',
    })
    return
  }

  // Best-effort storage persistence and quota check
  try {
    const estimate = await estimateOfflineStorage()
    if (estimate && estimate.quotaBytes - estimate.usageBytes < 25 * 1024 * 1024) {
      setState({
        phase: 'idle',
        error: 'Not enough free browser storage to download the full Bible (~25 MB needed).',
      })
      return
    }
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {})
    }
  } catch {
    // Continue even if storage estimate API fails
  }

  cleanupWorker()
  setState({
    phase: 'downloading',
    loadedBytes: 0,
    totalBytes: null,
    completedBooks: 0,
    totalBooks: 66,
    error: null,
  })

  const worker = new Worker(
    new URL('../workers/offlineBibleWorker.ts', import.meta.url),
    { type: 'module' },
  )
  activeWorker = worker

  worker.addEventListener('message', (event: MessageEvent<OfflineBibleWorkerResponse>) => {
    const msg = event.data
    if (msg.type === 'progress') {
      setState({
        phase: msg.phase,
        loadedBytes: msg.loadedBytes ?? state.loadedBytes,
        totalBytes: msg.totalBytes ?? state.totalBytes,
        completedBooks: msg.completedBooks,
        totalBooks: msg.totalBooks,
        error: null,
      })
      return
    }

    if (msg.type === 'done') {
      cleanupWorker()
      setState({
        phase: 'idle',
        completedBooks: msg.meta.bookCount,
        totalBooks: msg.meta.bookCount,
        error: null,
      })
      invalidateOfflineQueries(msg.meta)
      return
    }

    if (msg.type === 'cancelled') {
      cleanupWorker()
      setState(INITIAL_SYNC_STATE)
      invalidateOfflineQueries()
      return
    }

    if (msg.type === 'error') {
      cleanupWorker()
      setState({
        phase: 'idle',
        error: msg.message,
      })
      invalidateOfflineQueries()
    }
  })

  worker.addEventListener('error', (event) => {
    cleanupWorker()
    setState({
      phase: 'idle',
      error: event.message || 'Offline Bible sync failed unexpectedly.',
    })
    invalidateOfflineQueries()
  })

  const request: OfflineBibleWorkerRequest = {
    type: 'download',
    translationId: DEFAULT_OFFLINE_TRANSLATION,
  }
  worker.postMessage(request)
}

/** Cancels an in-progress offline Bible download or indexing run. */
export function cancelOfflineBibleDownload(): void {
  if (activeWorker) {
    const request: OfflineBibleWorkerRequest = { type: 'cancel' }
    activeWorker.postMessage(request)
  } else {
    setState(INITIAL_SYNC_STATE)
  }
}

/** Clears all offline Bible chapters and search indexes from IndexedDB. */
export async function clearOfflineBible(): Promise<void> {
  if (state.phase === 'clearing') return
  cancelOfflineBibleDownload()
  cleanupWorker()

  setState({
    ...INITIAL_SYNC_STATE,
    phase: 'clearing',
  })

  try {
    await clearOfflineBibleData(DEFAULT_OFFLINE_TRANSLATION)
    setState(INITIAL_SYNC_STATE)
    invalidateOfflineQueries()
  } catch {
    setState({
      ...INITIAL_SYNC_STATE,
      error: 'Could not clear offline Bible storage.',
    })
  }
}
