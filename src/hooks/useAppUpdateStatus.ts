import { useSyncExternalStore } from 'react'
import {
  type AppUpdateStatus,
  getAppUpdateStatus,
  subscribeAppUpdateStatus,
} from '@/lib/pwaUpdate'

/** Subscribes to the shared background PWA update check status. */
export function useAppUpdateStatus(): AppUpdateStatus {
  return useSyncExternalStore(
    subscribeAppUpdateStatus,
    getAppUpdateStatus,
    () => 'idle',
  )
}
