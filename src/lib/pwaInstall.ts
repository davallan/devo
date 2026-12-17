interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
  prompt(): Promise<void>
}

export interface PwaInstallState {
  canPromptNative: boolean
  showIosInstructions: boolean
  isInstalled: boolean
  isDismissed: boolean
  isPrompting: boolean
}

const INSTALL_DISMISSED_KEY = 'devo:pwa_install_dismissed'

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  )
}

function isIosSafariBrowser(): boolean {
  if (typeof window === 'undefined' || isStandaloneDisplay()) return false
  const ua = window.navigator.userAgent
  const isIosDevice =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  if (!isIosDevice) return false
  // Safari on iOS lacks CriOS/FxiOS/OPiOS/EdgiOS tokens and supports Share -> Add to Home Screen
  return /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua)
}

function readDismissedFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function buildInitialState(): PwaInstallState {
  const installed = isStandaloneDisplay()
  return {
    canPromptNative: false,
    showIosInstructions: !installed && isIosSafariBrowser(),
    isInstalled: installed,
    isDismissed: readDismissedFlag(),
    isPrompting: false,
  }
}

let currentState: PwaInstallState = buildInitialState()
let deferredPrompt: BeforeInstallPromptEvent | null = null
let listenersInitialized = false
const subscribers = new Set<() => void>()

function updateState(patch: Partial<PwaInstallState>): void {
  currentState = { ...currentState, ...patch }
  for (const listener of subscribers) {
    listener()
  }
}

export function initPwaInstallListeners(): void {
  if (listenersInitialized || typeof window === 'undefined') return
  listenersInitialized = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    updateState({
      canPromptNative: true,
      showIosInstructions: false,
      isInstalled: false,
    })
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    updateState({
      canPromptNative: false,
      showIosInstructions: false,
      isInstalled: true,
      isPrompting: false,
    })
  })

  const syncDisplayMode = () => {
    const installed = isStandaloneDisplay()
    updateState({
      isInstalled: installed,
      canPromptNative: installed ? false : deferredPrompt !== null,
      showIosInstructions: !installed && deferredPrompt === null && isIosSafariBrowser(),
    })
  }

  window.matchMedia('(display-mode: standalone)').addEventListener('change', syncDisplayMode)
  window.matchMedia('(display-mode: fullscreen)').addEventListener('change', syncDisplayMode)
}

initPwaInstallListeners()

export function getPwaInstallState(): PwaInstallState {
  return currentState
}

export function subscribePwaInstall(listener: () => void): () => void {
  subscribers.add(listener)
  return () => {
    subscribers.delete(listener)
  }
}

export function dismissPwaInstall(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1')
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  updateState({ isDismissed: true })
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const promptEvent = deferredPrompt
  if (!promptEvent || currentState.isPrompting) {
    return 'unavailable'
  }

  updateState({ isPrompting: true })
  try {
    await promptEvent.prompt()
    const { outcome } = await promptEvent.userChoice
    deferredPrompt = null

    if (outcome === 'accepted') {
      updateState({
        canPromptNative: false,
        showIosInstructions: false,
        isInstalled: true,
        isPrompting: false,
      })
      return 'accepted'
    }

    dismissPwaInstall()
    updateState({
      canPromptNative: false,
      isPrompting: false,
    })
    return 'dismissed'
  } catch (err) {
    console.error('PWA install prompt failed:', err)
    deferredPrompt = null
    updateState({ canPromptNative: false, isPrompting: false })
    return 'unavailable'
  }
}
