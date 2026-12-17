import { queryClient } from '@/lib/queryClient'

export type AppUpdateStatus = 'idle' | 'checking' | 'up-to-date' | 'update-ready' | 'error'

const MIN_STATUS_DISPLAY_MS = 2000
const AUTO_DISMISS_MS = 2200
const ERROR_DISMISS_MS = 2600
const UPDATE_RELOAD_DELAY_MS = 2000
const INSTALL_TIMEOUT_MS = 15_000

function wait(ms: number): Promise<void> {
  if (ms <= 0 || typeof window === 'undefined') return Promise.resolve()
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

async function ensureMinimumElapsed(
  startedAt: number,
  minMs = MIN_STATUS_DISPLAY_MS,
): Promise<void> {
  const remaining = minMs - (Date.now() - startedAt)
  if (remaining > 0) {
    await wait(remaining)
  }
}

let currentStatus: AppUpdateStatus = 'idle'
let activeCheckPromise: Promise<AppUpdateStatus> | null = null
let dismissTimer: number | null = null
const listeners = new Set<() => void>()

function emitStatus(next: AppUpdateStatus): void {
  if (dismissTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(dismissTimer)
    dismissTimer = null
  }
  currentStatus = next
  for (const listener of listeners) {
    listener()
  }
}

function scheduleAutoDismiss(expectedStatus: AppUpdateStatus, delayMs: number): void {
  if (typeof window === 'undefined') return
  dismissTimer = window.setTimeout(() => {
    dismissTimer = null
    if (currentStatus === expectedStatus) {
      emitStatus('idle')
    }
  }, delayMs)
}

export function getAppUpdateStatus(): AppUpdateStatus {
  return currentStatus
}

export function subscribeAppUpdateStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function dismissAppUpdateStatus(): void {
  if (currentStatus === 'checking') return
  emitStatus('idle')
}

export function reloadToApplyUpdate(): void {
  if (typeof window !== 'undefined') {
    window.location.reload()
  }
}

function waitForWorkerActivation(worker: ServiceWorker): Promise<boolean> {
  if (worker.state === 'activated' || worker.state === 'installed') {
    return Promise.resolve(true)
  }
  if (worker.state === 'redundant') {
    return Promise.resolve(false)
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange)
      resolve(false)
    }, INSTALL_TIMEOUT_MS)

    const onStateChange = () => {
      if (worker.state === 'activated' || worker.state === 'installed') {
        window.clearTimeout(timer)
        worker.removeEventListener('statechange', onStateChange)
        resolve(true)
      } else if (worker.state === 'redundant') {
        window.clearTimeout(timer)
        worker.removeEventListener('statechange', onStateChange)
        resolve(false)
      }
    }

    worker.addEventListener('statechange', onStateChange)
  })
}

/**
 * Checks for a Service Worker app update and refreshes active queries quietly in
 * the background without tearing down the UI or wiping user caches.
 */
export function checkForAppUpdate(): Promise<AppUpdateStatus> {
  if (activeCheckPromise) return activeCheckPromise

  activeCheckPromise = (async (): Promise<AppUpdateStatus> => {
    const checkingStartedAt = Date.now()
    emitStatus('checking')

    // Refresh cached data in the background regardless of whether a new app bundle exists
    const invalidatePromise = queryClient.invalidateQueries().catch(() => undefined)

    try {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        await invalidatePromise
        await ensureMinimumElapsed(checkingStartedAt)
        emitStatus('up-to-date')
        scheduleAutoDismiss('up-to-date', AUTO_DISMISS_MS)
        return 'up-to-date'
      }

      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) {
        await invalidatePromise
        await ensureMinimumElapsed(checkingStartedAt)
        emitStatus('up-to-date')
        scheduleAutoDismiss('up-to-date', AUTO_DISMISS_MS)
        return 'up-to-date'
      }

      let foundWorker: ServiceWorker | null = reg.installing ?? reg.waiting ?? null
      let controllerChanged = false

      const onUpdateFound = () => {
        if (reg.installing) {
          foundWorker = reg.installing
        }
      }
      const onControllerChange = () => {
        controllerChanged = true
      }

      reg.addEventListener('updatefound', onUpdateFound)
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

      let updateReady = false
      try {
        await Promise.all([reg.update(), invalidatePromise])
        const candidateWorker = foundWorker ?? reg.installing ?? reg.waiting

        if (candidateWorker) {
          const activated = await waitForWorkerActivation(candidateWorker)
          if (activated || controllerChanged) {
            if (candidateWorker.state === 'installed') {
              candidateWorker.postMessage({ type: 'SKIP_WAITING' })
            }
            updateReady = true
          }
        } else if (controllerChanged) {
          updateReady = true
        }
      } finally {
        reg.removeEventListener('updatefound', onUpdateFound)
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      }

      await ensureMinimumElapsed(checkingStartedAt)

      if (updateReady) {
        emitStatus('update-ready')
        await wait(UPDATE_RELOAD_DELAY_MS)
        reloadToApplyUpdate()
        return 'update-ready'
      }

      emitStatus('up-to-date')
      scheduleAutoDismiss('up-to-date', AUTO_DISMISS_MS)
      return 'up-to-date'
    } catch (err) {
      console.error('Failed to check for app updates:', err)
      await ensureMinimumElapsed(checkingStartedAt)
      emitStatus('error')
      scheduleAutoDismiss('error', ERROR_DISMISS_MS)
      return 'error'
    } finally {
      activeCheckPromise = null
    }
  })()

  return activeCheckPromise
}
