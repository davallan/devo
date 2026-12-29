import {
  DEFAULT_READING_SETTINGS,
  DEFAULT_TIMER_GOAL_MINUTES,
  TIMER_GOAL_OPTIONS,
  type CustomReadingPlan,
  type ReadingSettings,
  type ThemeMode,
} from '@/contexts/preferences-context'

export const DEVICE_ID_STORAGE_KEY = 'devo:device_id:v1'

export interface AccountReadingPlan {
  showOt: boolean
  showWisdom: boolean
  showNt: boolean
  showSpurgeonDevotional: boolean
  customReadingPlan: CustomReadingPlan | null
}

export function extractAccountReadingPlan(settings: ReadingSettings): AccountReadingPlan {
  return {
    showOt: settings.showOt,
    showWisdom: settings.showWisdom,
    showNt: settings.showNt,
    showSpurgeonDevotional: settings.showSpurgeonDevotional,
    customReadingPlan: settings.customReadingPlan,
  }
}

export interface DeviceSettingsSnapshot {
  theme: ThemeMode
  readingSettings: ReadingSettings
  updatedAt: number
}

export interface ResolvedDevicePreferences {
  snapshot: DeviceSettingsSnapshot
  isRegisteredDevice: boolean
  registeredDeviceIds: string[]
}

function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Returns a stable per-device identifier persisted in localStorage.
 * Intentionally preserved across sign-out so the device keeps its identity.
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server'
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)?.trim()
    if (existing && /^[A-Za-z0-9_-]{6,128}$/.test(existing)) {
      return existing
    }
    const created = generateDeviceId()
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created)
    return created
  } catch {
    return generateDeviceId()
  }
}

export function normalizeThemeMode(val: unknown, fallback: ThemeMode = 'system'): ThemeMode {
  return val === 'light' || val === 'dark' || val === 'system' ? val : fallback
}

export function clampGoalMinutes(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val)
  if (!Number.isFinite(n)) return DEFAULT_TIMER_GOAL_MINUTES
  if (TIMER_GOAL_OPTIONS.includes(n as (typeof TIMER_GOAL_OPTIONS)[number])) return n
  return DEFAULT_TIMER_GOAL_MINUTES
}

function toTimestampMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (val as { toMillis: () => number }).toMillis()
    if (Number.isFinite(ms) && ms > 0) return ms
  }
  return 0
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

/**
 * Resolves the effective settings for `deviceId` from a Firestore preferences document.
 * - If `devices[deviceId]` exists, returns that device's own settings.
 * - If `deviceId` is new (unregistered), inherits the most recently recorded device
 *   settings (falling back to legacy top-level fields for pre-per-device accounts).
 */
export function resolveDevicePreferencesFromDoc(
  data: Record<string, unknown>,
  deviceId: string,
  mergeReadingSettings: (
    base: ReadingSettings,
    patch: Partial<ReadingSettings> & { backgroundAnimated?: unknown },
    legacyPlanId?: unknown,
  ) => ReadingSettings,
): ResolvedDevicePreferences {
  const rawDevices = isPlainRecord(data.devices) ? data.devices : {}
  const registeredDeviceIds = Object.keys(rawDevices).filter((id) => isPlainRecord(rawDevices[id]))

  const parseEntry = (
    raw: Record<string, unknown>,
    fallbackLegacyPlanId?: unknown,
  ): DeviceSettingsSnapshot => {
    const theme = normalizeThemeMode(raw.theme, 'system')
    const rawReading = isPlainRecord(raw.readingSettings)
      ? (raw.readingSettings as Partial<ReadingSettings> & { backgroundAnimated?: unknown })
      : {}
    const readingSettings = mergeReadingSettings(
      DEFAULT_READING_SETTINGS,
      rawReading,
      fallbackLegacyPlanId,
    )
    return {
      theme,
      readingSettings,
      updatedAt: toTimestampMillis(raw.updatedAt),
    }
  }

  const existingRaw = rawDevices[deviceId]
  if (isPlainRecord(existingRaw)) {
    return {
      snapshot: parseEntry(existingRaw, data.planId),
      isRegisteredDevice: true,
      registeredDeviceIds,
    }
  }

  // Unregistered device: find the most recently updated device settings across the account.
  let latestEntry: DeviceSettingsSnapshot | null = null
  const preferredLastId = typeof data.lastDeviceId === 'string' ? data.lastDeviceId : null

  for (const id of registeredDeviceIds) {
    const candidateRaw = rawDevices[id]
    if (!isPlainRecord(candidateRaw)) continue
    const candidate = parseEntry(candidateRaw, data.planId)
    if (
      !latestEntry ||
      candidate.updatedAt > latestEntry.updatedAt ||
      (candidate.updatedAt === latestEntry.updatedAt && id === preferredLastId)
    ) {
      latestEntry = candidate
    }
  }

  if (latestEntry) {
    return {
      snapshot: latestEntry,
      isRegisteredDevice: false,
      registeredDeviceIds,
    }
  }

  // Fallback for legacy accounts without a `devices` map yet: inherit top-level preferences.
  return {
    snapshot: parseEntry(data, data.planId),
    isRegisteredDevice: false,
    registeredDeviceIds,
  }
}

/**
 * Resolves the account-wide daily timer goal (shared across all devices) from a
 * Firestore preferences document, falling back to the most recently updated
 * legacy per-device entry if the top-level field is absent.
 */
export function resolveAccountTimerGoalMinutes(data: Record<string, unknown>): number {
  if (typeof data.timerGoalMinutes === 'number') {
    return clampGoalMinutes(data.timerGoalMinutes)
  }

  const rawDevices = isPlainRecord(data.devices) ? data.devices : {}
  const preferredLastId = typeof data.lastDeviceId === 'string' ? data.lastDeviceId : null
  let latestGoal: number | null = null
  let latestUpdatedAt = -1

  for (const [id, candidateRaw] of Object.entries(rawDevices)) {
    if (!isPlainRecord(candidateRaw) || typeof candidateRaw.timerGoalMinutes !== 'number') {
      continue
    }
    const updatedAt = toTimestampMillis(candidateRaw.updatedAt)
    if (
      latestGoal === null ||
      updatedAt > latestUpdatedAt ||
      (updatedAt === latestUpdatedAt && id === preferredLastId)
    ) {
      latestGoal = clampGoalMinutes(candidateRaw.timerGoalMinutes)
      latestUpdatedAt = updatedAt
    }
  }

  return latestGoal ?? DEFAULT_TIMER_GOAL_MINUTES
}

/**
 * Resolves the account-wide reading schedule (shared across all devices) from a
 * Firestore preferences document.
 * - Uses top-level `readingPlan` when present.
 * - Otherwise falls back to the most recently updated legacy per-device entry
 *   (or legacy top-level `readingSettings`/`planId`) so existing accounts keep
 *   their latest reading plan seamlessly.
 */
export function resolveAccountReadingPlan(
  data: Record<string, unknown>,
  mergeReadingSettings: (
    base: ReadingSettings,
    patch: Partial<ReadingSettings> & { backgroundAnimated?: unknown },
    legacyPlanId?: unknown,
  ) => ReadingSettings,
): AccountReadingPlan {
  if (isPlainRecord(data.readingPlan)) {
    const merged = mergeReadingSettings(
      DEFAULT_READING_SETTINGS,
      data.readingPlan as Partial<ReadingSettings>,
      data.planId,
    )
    return extractAccountReadingPlan(merged)
  }

  const rawDevices = isPlainRecord(data.devices) ? data.devices : {}
  const preferredLastId = typeof data.lastDeviceId === 'string' ? data.lastDeviceId : null
  let latestPlan: AccountReadingPlan | null = null
  let latestUpdatedAt = -1

  for (const [id, candidateRaw] of Object.entries(rawDevices)) {
    if (!isPlainRecord(candidateRaw) || !isPlainRecord(candidateRaw.readingSettings)) {
      continue
    }
    const updatedAt = toTimestampMillis(candidateRaw.updatedAt)
    if (
      latestPlan === null ||
      updatedAt > latestUpdatedAt ||
      (updatedAt === latestUpdatedAt && id === preferredLastId)
    ) {
      const merged = mergeReadingSettings(
        DEFAULT_READING_SETTINGS,
        candidateRaw.readingSettings as Partial<ReadingSettings> & { backgroundAnimated?: unknown },
        data.planId,
      )
      latestPlan = extractAccountReadingPlan(merged)
      latestUpdatedAt = updatedAt
    }
  }

  if (latestPlan) return latestPlan

  const topLevelReading = isPlainRecord(data.readingSettings)
    ? (data.readingSettings as Partial<ReadingSettings> & { backgroundAnimated?: unknown })
    : {}
  return extractAccountReadingPlan(
    mergeReadingSettings(DEFAULT_READING_SETTINGS, topLevelReading, data.planId),
  )
}
