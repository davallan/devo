import { doc, type Firestore, type Timestamp } from 'firebase/firestore'

export function toMillis(val: Timestamp | number | null | undefined): number {
  if (!val) return Date.now()
  if (typeof val === 'number') return val
  return val.toMillis()
}

export function userPreferencesDoc(firestore: Firestore, uid: string) {
  return doc(firestore, 'users', uid, 'settings', 'preferences')
}
