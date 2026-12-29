import type {
  ConcreteColorTheme,
  ReadingFontFamily,
} from '@/contexts/preferences-context'

export type VerseImageMode = 'light' | 'dark'
export type VerseImageBackgroundEffect =
  | 'mesh'
  | 'smoke'
  | 'rays'
  | 'grain'
  | 'warp'
  | 'neuro'
  | 'solid'
export type VerseImageAspectRatio = 'square' | 'portrait' | 'story' | 'landscape'
export type VerseImageAlignment = 'center' | 'left'

export interface VerseImageConfig {
  text: string
  reference: string
  colorTheme: ConcreteColorTheme
  mode: VerseImageMode
  backgroundEffect: VerseImageBackgroundEffect
  frameSeed: number
  fontFamily: ReadingFontFamily
  aspectRatio: VerseImageAspectRatio
  alignment: VerseImageAlignment
  framed: boolean
  showAttribution: boolean
}

export interface SavedVerseImageConfig extends VerseImageConfig {
  id: string
  createdAt: number
}

/** Pure config payload persisted to Firestore (never includes rendered image data). */
export interface StoredVerseImageConfig extends VerseImageConfig {
  createdAt: number
}

export interface VerseImageDraft {
  text: string
  reference: string
}

export interface VerseImagePalette {
  background: string
  foreground: string
  primary: string
  muted: string
  border: string
  meshColors: [string, string, string, string]
  isDark: boolean
}

export const VERSE_IMAGE_PALETTES: Record<
  ConcreteColorTheme,
  { light: VerseImagePalette; dark: VerseImagePalette }
> = {
  parchment: {
    light: {
      background: '#FAF8F5',
      foreground: '#1C1917',
      primary: '#7C5338',
      muted: '#78716C',
      border: '#E7E0D6',
      meshColors: ['#FAF8F5', '#F4EFE8', '#EBE2D5', '#DFD0BE'],
      isDark: false,
    },
    dark: {
      background: '#121110',
      foreground: '#F5F2EC',
      primary: '#D4A373',
      muted: '#A8A29E',
      border: '#2E2A24',
      meshColors: ['#121110', '#1C1A17', '#2E2A24', '#4A3828'],
      isDark: true,
    },
  },
  sepia: {
    light: {
      background: '#F4ECD8',
      foreground: '#2C2218',
      primary: '#6B4423',
      muted: '#736250',
      border: '#DFD3BA',
      meshColors: ['#F4ECD8', '#ECE2CB', '#E2D4B7', '#D3C09B'],
      isDark: false,
    },
    dark: {
      background: '#1A1612',
      foreground: '#EFE6D5',
      primary: '#E09F67',
      muted: '#A89A88',
      border: '#382F26',
      meshColors: ['#1A1612', '#241E18', '#382F26', '#543D28'],
      isDark: true,
    },
  },
  sage: {
    light: {
      background: '#F4F7F4',
      foreground: '#1A241E',
      primary: '#3B6248',
      muted: '#627368',
      border: '#D8E2DA',
      meshColors: ['#F4F7F4', '#EAEFE9', '#DDE7DF', '#C9DACD'],
      isDark: false,
    },
    dark: {
      background: '#101512',
      foreground: '#ECF2EE',
      primary: '#7FB693',
      muted: '#94A69A',
      border: '#28352D',
      meshColors: ['#101512', '#18201B', '#28352D', '#2F4A39'],
      isDark: true,
    },
  },
  slate: {
    light: {
      background: '#F5F7FA',
      foreground: '#171E29',
      primary: '#36537A',
      muted: '#636E80',
      border: '#DCE2EC',
      meshColors: ['#F5F7FA', '#EBF0F6', '#DFE6F0', '#CCD9EA'],
      isDark: false,
    },
    dark: {
      background: '#0F141C',
      foreground: '#EDF2F7',
      primary: '#7FA6DC',
      muted: '#94A1B3',
      border: '#263142',
      meshColors: ['#0F141C', '#171F2B', '#263142', '#2E405B'],
      isDark: true,
    },
  },
  midnight: {
    light: {
      background: '#000000',
      foreground: '#F4F4F6',
      primary: '#9BB5E0',
      muted: '#8E8E98',
      border: '#1F1F26',
      meshColors: ['#000000', '#06070A', '#10131C', '#1B2436'],
      isDark: true,
    },
    dark: {
      background: '#000000',
      foreground: '#F4F4F6',
      primary: '#9BB5E0',
      muted: '#8E8E98',
      border: '#1F1F26',
      meshColors: ['#000000', '#06070A', '#10131C', '#1B2436'],
      isDark: true,
    },
  },
}

export const VERSE_IMAGE_THEME_OPTIONS: ReadonlyArray<{
  value: ConcreteColorTheme
  label: string
}> = [
  { value: 'parchment', label: 'Parchment' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'sage', label: 'Sage' },
  { value: 'slate', label: 'Slate' },
  { value: 'midnight', label: 'Midnight' },
]

export const VERSE_IMAGE_BACKGROUND_OPTIONS: ReadonlyArray<{
  value: VerseImageBackgroundEffect
  label: string
}> = [
  { value: 'mesh', label: 'Drift' },
  { value: 'smoke', label: 'Halo' },
  { value: 'rays', label: 'Rays' },
  { value: 'grain', label: 'Grain' },
  { value: 'warp', label: 'Silk' },
  { value: 'neuro', label: 'Ripples' },
  { value: 'solid', label: 'None' },
]

export interface AspectRatioSpec {
  value: VerseImageAspectRatio
  label: string
  ratioLabel: string
  width: number
  height: number
}

export const VERSE_IMAGE_ASPECT_RATIOS: Record<VerseImageAspectRatio, AspectRatioSpec> = {
  square: {
    value: 'square',
    label: 'Square',
    ratioLabel: '1:1',
    width: 1080,
    height: 1080,
  },
  portrait: {
    value: 'portrait',
    label: 'Portrait',
    ratioLabel: '4:5',
    width: 1080,
    height: 1350,
  },
  story: {
    value: 'story',
    label: 'Story',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
  },
  landscape: {
    value: 'landscape',
    label: 'Wide',
    ratioLabel: '16:9',
    width: 1600,
    height: 900,
  },
}

export const VERSE_IMAGE_FONT_SPECS: Record<
  ReadingFontFamily,
  { stack: string; preloadFamily?: string }
> = {
  serif: {
    stack: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  },
  'modern-serif': {
    stack: '"Literata", "Charter", Cambria, Georgia, serif',
    preloadFamily: 'Literata',
  },
  'editorial-serif': {
    stack: '"Newsreader", Georgia, serif',
    preloadFamily: 'Newsreader',
  },
  sans: {
    stack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  'humanist-sans': {
    stack: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    preloadFamily: 'Source Sans 3',
  },
  dyslexic: {
    stack: '"Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    preloadFamily: 'Lexend',
  },
  mono: {
    stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  },
}

export const DEFAULT_SAMPLE_VERSE: VerseImageDraft = {
  text: 'The LORD is my shepherd; I shall not want. He makes me lie down in green pastures; He leads me beside quiet waters. He restores my soul.',
  reference: 'Psalm 23:1–3',
}

/** Resolves the effective palette for a given color theme + light/dark mode. */
export function resolveVerseImagePalette(
  colorTheme: ConcreteColorTheme,
  mode: VerseImageMode,
): VerseImagePalette {
  const effectiveMode: VerseImageMode = colorTheme === 'midnight' ? 'dark' : mode
  return VERSE_IMAGE_PALETTES[colorTheme][effectiveMode]
}

const VERSE_IMAGE_DRAFT_KEY = 'devo:verse_image_draft:v1'
export const SAVED_VERSE_IMAGE_CONFIGS_KEY = 'devo:verse_image_configs:v1'
export const VERSE_IMAGE_CONFIGS_UPDATED_EVENT = 'devo:verse-image-configs-updated'
export const MAX_SAVED_VERSE_IMAGE_CONFIGS = 40

/** Stores a selected verse draft in sessionStorage before opening `/bible/verse-image`. */
export function saveVerseImageDraft(draft: VerseImageDraft): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(VERSE_IMAGE_DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Ignore storage errors
  }
}

/** Reads any pending verse draft from sessionStorage. */
export function readVerseImageDraft(): VerseImageDraft | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(VERSE_IMAGE_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<VerseImageDraft>
    const text = typeof parsed.text === 'string' ? parsed.text.trim() : ''
    const reference = typeof parsed.reference === 'string' ? parsed.reference.trim() : ''
    if (!text && !reference) return null
    return { text, reference }
  } catch {
    return null
  }
}

/** Clears any pending verse draft after it has been loaded into the studio. */
export function clearVerseImageDraft(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(VERSE_IMAGE_DRAFT_KEY)
  } catch {
    // Ignore storage errors
  }
}

function isValidColorTheme(val: unknown): val is ConcreteColorTheme {
  return (
    val === 'parchment' ||
    val === 'sepia' ||
    val === 'sage' ||
    val === 'slate' ||
    val === 'midnight'
  )
}

function isValidBackgroundEffect(val: unknown): val is VerseImageBackgroundEffect {
  return (
    val === 'mesh' ||
    val === 'smoke' ||
    val === 'rays' ||
    val === 'grain' ||
    val === 'warp' ||
    val === 'neuro' ||
    val === 'solid'
  )
}

function isValidFontFamily(val: unknown): val is ReadingFontFamily {
  return (
    val === 'serif' ||
    val === 'modern-serif' ||
    val === 'editorial-serif' ||
    val === 'sans' ||
    val === 'humanist-sans' ||
    val === 'dyslexic' ||
    val === 'mono'
  )
}

function isValidAspectRatio(val: unknown): val is VerseImageAspectRatio {
  return val === 'square' || val === 'portrait' || val === 'story' || val === 'landscape'
}

/** Validates and normalizes a raw config record (never includes rendered image data). */
export function normalizeSavedVerseImageConfig(
  id: string,
  raw: unknown,
): SavedVerseImageConfig | null {
  if (!id || !raw || typeof raw !== 'object') return null
  const rec = raw as Partial<SavedVerseImageConfig>
  if (typeof rec.text !== 'string' || !rec.text.trim()) return null
  const colorTheme = isValidColorTheme(rec.colorTheme) ? rec.colorTheme : 'parchment'
  return {
    id,
    createdAt:
      typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt)
        ? rec.createdAt
        : Date.now(),
    text: rec.text,
    reference: typeof rec.reference === 'string' ? rec.reference : '',
    colorTheme,
    mode: colorTheme === 'midnight' ? 'dark' : rec.mode === 'dark' ? 'dark' : 'light',
    backgroundEffect: isValidBackgroundEffect(rec.backgroundEffect)
      ? rec.backgroundEffect
      : 'mesh',
    frameSeed:
      typeof rec.frameSeed === 'number' && Number.isFinite(rec.frameSeed)
        ? rec.frameSeed
        : 12000,
    fontFamily: isValidFontFamily(rec.fontFamily) ? rec.fontFamily : 'serif',
    aspectRatio: isValidAspectRatio(rec.aspectRatio) ? rec.aspectRatio : 'square',
    alignment: rec.alignment === 'left' ? 'left' : 'center',
    framed: typeof rec.framed === 'boolean' ? rec.framed : true,
    showAttribution: typeof rec.showAttribution === 'boolean' ? rec.showAttribution : false,
  }
}

/** Explicitly picks only the lightweight generation parameters for storage (never image bytes). */
export function serializeVerseImageConfigForStorage(
  config: VerseImageConfig,
  createdAt: number,
): StoredVerseImageConfig {
  return {
    text: config.text.trim(),
    reference: config.reference.trim(),
    colorTheme: config.colorTheme,
    mode: config.colorTheme === 'midnight' ? 'dark' : config.mode,
    backgroundEffect: config.backgroundEffect,
    frameSeed: Number.isFinite(config.frameSeed) ? config.frameSeed : 12000,
    fontFamily: config.fontFamily,
    aspectRatio: config.aspectRatio,
    alignment: config.alignment,
    framed: Boolean(config.framed),
    showAttribution: Boolean(config.showAttribution),
    createdAt,
  }
}

/** Loads locally saved verse image generation configurations (never stores rendered images). */
export function loadSavedVerseImageConfigs(): SavedVerseImageConfig[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(SAVED_VERSE_IMAGE_CONFIGS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const out: SavedVerseImageConfig[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Partial<SavedVerseImageConfig>
      if (typeof rec.id !== 'string' || !rec.id) continue
      const normalized = normalizeSavedVerseImageConfig(rec.id, rec)
      if (normalized) out.push(normalized)
    }
    return out.slice(0, MAX_SAVED_VERSE_IMAGE_CONFIGS)
  } catch {
    return []
  }
}

export function isSameVerseImageConfig(a: VerseImageConfig, b: VerseImageConfig): boolean {
  return (
    a.text.trim() === b.text.trim() &&
    a.reference.trim() === b.reference.trim() &&
    a.colorTheme === b.colorTheme &&
    a.mode === b.mode &&
    a.backgroundEffect === b.backgroundEffect &&
    a.frameSeed === b.frameSeed &&
    a.fontFamily === b.fontFamily &&
    a.aspectRatio === b.aspectRatio &&
    a.alignment === b.alignment &&
    a.framed === b.framed &&
    a.showAttribution === b.showAttribution
  )
}

export function generateVerseImageConfigId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `vi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Removes locally cached verse image configurations (e.g., after migrating to Firestore). */
export function clearLocalSavedVerseImageConfigs(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(SAVED_VERSE_IMAGE_CONFIGS_KEY)
    window.dispatchEvent(new CustomEvent(VERSE_IMAGE_CONFIGS_UPDATED_EVENT))
  } catch {
    // Ignore storage errors
  }
}

/** Persists a verse image configuration locally in localStorage, deduplicating identical configs. */
export function saveVerseImageConfig(config: VerseImageConfig): SavedVerseImageConfig[] {
  const existing = loadSavedVerseImageConfigs()
  const normalized: VerseImageConfig = {
    ...config,
    text: config.text.trim(),
    reference: config.reference.trim(),
  }
  const filtered = existing.filter((item) => !isSameVerseImageConfig(item, normalized))
  const entry: SavedVerseImageConfig = {
    ...normalized,
    id: generateVerseImageConfigId(),
    createdAt: Date.now(),
  }
  const next = [entry, ...filtered].slice(0, MAX_SAVED_VERSE_IMAGE_CONFIGS)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVED_VERSE_IMAGE_CONFIGS_KEY, JSON.stringify(next))
      window.dispatchEvent(new CustomEvent(VERSE_IMAGE_CONFIGS_UPDATED_EVENT))
    } catch {
      // Ignore storage quota errors
    }
  }
  return next
}

/** Deletes a saved verse image configuration by ID from localStorage. */
export function deleteVerseImageConfig(id: string): SavedVerseImageConfig[] {
  const existing = loadSavedVerseImageConfigs()
  const next = existing.filter((item) => item.id !== id)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVED_VERSE_IMAGE_CONFIGS_KEY, JSON.stringify(next))
      window.dispatchEvent(new CustomEvent(VERSE_IMAGE_CONFIGS_UPDATED_EVENT))
    } catch {
      // Ignore storage errors
    }
  }
  return next
}
