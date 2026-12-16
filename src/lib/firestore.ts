import { doc, type Firestore } from 'firebase/firestore'

/** Normalizes Firestore Timestamp, numeric epoch, or nullish values safely to milliseconds. */
export function toMillis(val: unknown): number {
  if (val == null) return Date.now()
  if (typeof val === 'number') return Number.isFinite(val) ? val : Date.now()
  if (
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis()
  }
  return Date.now()
}

export function userPreferencesDoc(firestore: Firestore, uid: string) {
  return doc(firestore, 'users', uid, 'settings', 'preferences')
}

/**
 * Resolves immediately when offline because Firebase persistent local cache
 * commits the mutation locally right away while server ack waits indefinitely.
 */
export function awaitFirestoreWrite(writePromise: Promise<unknown>): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    void writePromise.catch((err) => {
      console.error('Offline Firestore write failed on sync:', err)
    })
    return Promise.resolve()
  }
  return writePromise.then(() => undefined)
}
