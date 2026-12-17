import { useSyncExternalStore } from 'react'
import {
  type PwaInstallState,
  getPwaInstallState,
  subscribePwaInstall,
} from '@/lib/pwaInstall'

const SERVER_SNAPSHOT: PwaInstallState = {
  canPromptNative: false,
  showIosInstructions: false,
  isInstalled: false,
  isDismissed: false,
  isPrompting: false,
}

/** Subscribes to browser PWA installability and prompt availability. */
export function usePwaInstall(): PwaInstallState {
  return useSyncExternalStore(
    subscribePwaInstall,
    getPwaInstallState,
    () => SERVER_SNAPSHOT,
  )
}
