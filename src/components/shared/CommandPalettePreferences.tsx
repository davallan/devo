import {
  Asterisk,
  ChevronRight,
  Gauge,
  Hash,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Type,
  Vibrate,
  Volume2,
  Wind,
} from 'lucide-react'
import { ColorPaletteSwatch } from '@/components/shared/PreferenceControls'
import {
  CommandGroup,
  CommandItem,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command'
import { AUDIO_SPEED_OPTIONS } from '@/contexts/passage-audio-context'
import {
  COLOR_PALETTE_LABELS,
  FONT_FAMILY_LABELS,
  usePreferences,
  type BackgroundAnimationSpeed,
  type BackgroundEffect,
  type ColorTheme,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ThemeMode,
} from '@/contexts/preferences-context'
import {
  BSB_PREVIEW_READERS,
  type BsbPreviewReader,
  getAudioReaderLabel,
} from '@/features/bible/lib/bsbApi'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { useIsMobile } from '@/hooks/useIsMobile'
import { setHapticsEnabled } from '@/lib/haptics'
import { checkForAppUpdate } from '@/lib/pwaUpdate'
import { cn } from '@/lib/utils'

export const TIER_PREFERENCE = '__tier_pref'

const QUICK_COLOR_THEMES: readonly ColorTheme[] = [
  'parchment',
  'sepia',
  'sage',
  'slate',
  'midnight',
  'random',
]

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const FONT_SIZE_OPTIONS: ReadonlyArray<{ value: ReadingFontSize; label: string; shortLabel: string }> = [
  { value: 'sm', label: 'Small', shortLabel: 'S' },
  { value: 'base', label: 'Medium', shortLabel: 'M' },
  { value: 'lg', label: 'Large', shortLabel: 'L' },
]

const LINE_SPACING_OPTIONS: ReadonlyArray<{ value: ReadingLineSpacing; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'relaxed', label: 'Relaxed' },
]

const FONT_FAMILY_ORDER: readonly ReadingFontFamily[] = [
  'serif',
  'modern-serif',
  'editorial-serif',
  'sans',
  'humanist-sans',
  'dyslexic',
  'mono',
]

const BACKGROUND_EFFECT_OPTIONS: ReadonlyArray<{ value: BackgroundEffect; label: string }> = [
  { value: 'mesh', label: 'Drift' },
  { value: 'smoke', label: 'Halo' },
  { value: 'rays', label: 'Rays' },
  { value: 'grain', label: 'Grain' },
  { value: 'warp', label: 'Silk' },
  { value: 'neuro', label: 'Ripples' },
  { value: 'random', label: 'Random' },
  { value: 'none', label: 'None' },
]

const BACKGROUND_SPEED_OPTIONS: ReadonlyArray<{ value: BackgroundAnimationSpeed; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

function cycleNext<T>(items: readonly T[], current: T): T {
  const idx = items.indexOf(current)
  return items[(idx + 1) % items.length]!
}

interface InlineOptionPillsProps<T extends string | number> {
  ariaLabel: string
  options: ReadonlyArray<{ value: T; label: string; shortLabel?: string }>
  value: T
  onChange: (next: T) => void
}

function InlineOptionPills<T extends string | number>({
  ariaLabel,
  options,
  value,
  onChange,
}: InlineOptionPillsProps<T>) {
  return (
    <span
      role="group"
      aria-label={ariaLabel}
      className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border/75 bg-muted/50 p-0.5"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            onClick={(e) => {
              e.stopPropagation()
              onChange(opt.value)
            }}
            className={cn(
              'min-h-7 cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-6 sm:px-2 sm:py-0.5 sm:text-[11px]',
              active
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {opt.shortLabel ? (
              <>
                <span className="sm:hidden">{opt.shortLabel}</span>
                <span className="hidden sm:inline">{opt.label}</span>
              </>
            ) : (
              opt.label
            )}
          </button>
        )
      })}
    </span>
  )
}

interface QuickPreferencesRootItemsProps {
  onOpenQuickPreferences: () => void
  onOpenFullSettings: () => void
}

/**
 * Compact 2-row Preferences group for the Command Palette root screen:
 * 1. Quick Preferences › (drills into full in-palette controls)
 * 2. Settings (opens /settings)
 */
export function QuickPreferencesRootItems({
  onOpenQuickPreferences,
  onOpenFullSettings,
}: QuickPreferencesRootItemsProps) {
  const { theme, readingSettings } = usePreferences()
  const themeLabel = theme === 'dark' ? 'Dark' : theme === 'light' ? 'Light' : 'System'
  const colorLabel = COLOR_PALETTE_LABELS[readingSettings.colorTheme]

  return (
    <>
      <CommandItem
        value="Quick Preferences appearance theme color font size spacing audio display"
        onSelect={onOpenQuickPreferences}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="font-medium">Quick Preferences</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <span>
            {themeLabel} · {colorLabel}
          </span>
          <ChevronRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
        </span>
      </CommandItem>

      <CommandItem
        value="Settings preferences appearance audio addons offline meaning search account"
        onSelect={onOpenFullSettings}
      >
        <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Settings</span>
      </CommandItem>
    </>
  )
}

interface SearchablePreferenceItemsProps {
  /** Include `TIER_PREFERENCE` keyword when rendered inside Command Mode search results. */
  usePreferenceTier?: boolean
  onRunToggle: (action: () => void) => void
  onRunAction: (action: () => void) => void
  onOpenFullSettings?: () => void
}

/**
 * Granular searchable preference commands shown ONLY while typing (in Command Mode
 * or inside the Quick Preferences subview), keeping the idle palette uncluttered.
 */
export function SearchablePreferenceItems({
  usePreferenceTier = false,
  onRunToggle,
  onRunAction,
  onOpenFullSettings,
}: SearchablePreferenceItemsProps) {
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()
  const updateStatus = useAppUpdateStatus()
  const isCheckingUpdate = updateStatus === 'checking' || updateStatus === 'update-ready'
  const isMobile = useIsMobile()
  const tierKeywords = usePreferenceTier ? [TIER_PREFERENCE] : undefined
  const selectedReader: BsbPreviewReader =
    readingSettings.audioReader === 'hays' || readingSettings.audioReader === 'david'
      ? readingSettings.audioReader
      : 'souer'

  return (
    <>
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.value
        return (
          <CommandItem
            key={`pref-theme:${opt.value}`}
            value={`Theme ${opt.label} appearance mode`}
            keywords={tierKeywords ? [...tierKeywords, 'theme', opt.label, 'appearance'] : undefined}
            onSelect={() => onRunToggle(() => setTheme(opt.value))}
          >
            {opt.value === 'dark' ? (
              <Moon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : opt.value === 'light' ? (
              <Sun className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span>Theme: {opt.label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {QUICK_COLOR_THEMES.map((id) => {
        const label = COLOR_PALETTE_LABELS[id]
        const active = readingSettings.colorTheme === id
        return (
          <CommandItem
            key={`pref-color:${id}`}
            value={`Color Palette ${label} theme appearance`}
            keywords={tierKeywords ? [...tierKeywords, 'color', 'palette', label] : undefined}
            onSelect={() => onRunToggle(() => void updateReadingSettings({ colorTheme: id }))}
          >
            <ColorPaletteSwatch themeId={id} className="h-4 w-4" />
            <span>Color: {label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {FONT_SIZE_OPTIONS.map((opt) => {
        const active = readingSettings.fontSize === opt.value
        return (
          <CommandItem
            key={`pref-size:${opt.value}`}
            value={`Font Size ${opt.label} text reading typography`}
            keywords={tierKeywords ? [...tierKeywords, 'font', 'size', 'text', opt.label] : undefined}
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ fontSize: opt.value }))
            }
          >
            <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Font Size: {opt.label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {LINE_SPACING_OPTIONS.map((opt) => {
        const active = readingSettings.lineSpacing === opt.value
        return (
          <CommandItem
            key={`pref-spacing:${opt.value}`}
            value={`Line Spacing ${opt.label} leading reading typography`}
            keywords={
              tierKeywords ? [...tierKeywords, 'line', 'spacing', opt.label] : undefined
            }
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ lineSpacing: opt.value }))
            }
          >
            <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Line Spacing: {opt.label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {FONT_FAMILY_ORDER.map((id) => {
        const label = FONT_FAMILY_LABELS[id]
        const active = readingSettings.fontFamily === id
        return (
          <CommandItem
            key={`pref-font:${id}`}
            value={`Reading Font ${label} typeface typography`}
            keywords={tierKeywords ? [...tierKeywords, 'font', 'typeface', label] : undefined}
            onSelect={() => onRunToggle(() => void updateReadingSettings({ fontFamily: id }))}
          >
            <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Font: {label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      <CommandItem
        value="Red Letters words of Christ Jesus toggle"
        keywords={tierKeywords ? [...tierKeywords, 'red', 'letters', 'christ'] : undefined}
        onSelect={() =>
          onRunToggle(() => void updateReadingSettings({ redLetters: !readingSettings.redLetters }))
        }
      >
        <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>{readingSettings.redLetters ? 'Hide Red Letters' : 'Show Red Letters'}</span>
        <CommandShortcut>{readingSettings.redLetters ? 'On' : 'Off'}</CommandShortcut>
      </CommandItem>

      <CommandItem
        value="Verse Numbers chapter numbers toggle"
        keywords={tierKeywords ? [...tierKeywords, 'verse', 'numbers'] : undefined}
        onSelect={() =>
          onRunToggle(
            () =>
              void updateReadingSettings({
                showVerseNumbers: !readingSettings.showVerseNumbers,
              }),
          )
        }
      >
        <Hash className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>
          {readingSettings.showVerseNumbers ? 'Hide Verse Numbers' : 'Show Verse Numbers'}
        </span>
        <CommandShortcut>{readingSettings.showVerseNumbers ? 'On' : 'Off'}</CommandShortcut>
      </CommandItem>

      <CommandItem
        value="Footnotes markers cross references study notes toggle"
        keywords={tierKeywords ? [...tierKeywords, 'footnotes', 'markers'] : undefined}
        onSelect={() =>
          onRunToggle(
            () =>
              void updateReadingSettings({
                showFootnotes: !readingSettings.showFootnotes,
              }),
          )
        }
      >
        <Asterisk className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>{readingSettings.showFootnotes ? 'Hide Footnotes' : 'Show Footnotes'}</span>
        <CommandShortcut>{readingSettings.showFootnotes ? 'On' : 'Off'}</CommandShortcut>
      </CommandItem>

      {BACKGROUND_EFFECT_OPTIONS.map((opt) => {
        const active = readingSettings.backgroundEffect === opt.value
        return (
          <CommandItem
            key={`pref-bg:${opt.value}`}
            value={`Background Effect ${opt.label} ambient shader`}
            keywords={
              tierKeywords ? [...tierKeywords, 'background', 'ambient', opt.label] : undefined
            }
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ backgroundEffect: opt.value }))
            }
          >
            <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Background: {opt.label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {BACKGROUND_SPEED_OPTIONS.map((opt) => {
        const active = readingSettings.backgroundSpeed === opt.value
        return (
          <CommandItem
            key={`pref-bg-speed:${opt.value}`}
            value={`Animation Speed ${opt.label} background motion`}
            keywords={
              tierKeywords ? [...tierKeywords, 'animation', 'motion', 'speed', opt.label] : undefined
            }
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ backgroundSpeed: opt.value }))
            }
          >
            <Wind className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Animation Speed: {opt.label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {AUDIO_SPEED_OPTIONS.map((rate) => {
        const active = readingSettings.audioPlaybackRate === rate
        return (
          <CommandItem
            key={`pref-audio-speed:${rate}`}
            value={`Audio Playback Speed ${rate}x rate listen`}
            keywords={
              tierKeywords ? [...tierKeywords, 'audio', 'playback', 'speed', `${rate}x`] : undefined
            }
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ audioPlaybackRate: rate }))
            }
          >
            <Gauge className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Audio Speed: {rate}×</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {BSB_PREVIEW_READERS.map((readerId) => {
        const label = getAudioReaderLabel(readerId)
        const active = selectedReader === readerId
        return (
          <CommandItem
            key={`pref-narrator:${readerId}`}
            value={`Audio Narrator ${label} voice reader`}
            keywords={tierKeywords ? [...tierKeywords, 'narrator', 'voice', 'audio', label] : undefined}
            onSelect={() =>
              onRunToggle(() => void updateReadingSettings({ audioReader: readerId }))
            }
          >
            <Volume2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Narrator: {label}</span>
            {active && <CommandShortcut>Active</CommandShortcut>}
          </CommandItem>
        )
      })}

      {isMobile && (
        <CommandItem
          value="Haptic Feedback vibration touch toggle"
          keywords={tierKeywords ? [...tierKeywords, 'haptics', 'vibration'] : undefined}
          onSelect={() => {
            const next = !readingSettings.hapticsEnabled
            setHapticsEnabled(next)
            onRunToggle(() => void updateReadingSettings({ hapticsEnabled: next }))
          }}
        >
          <Vibrate className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Haptic Feedback</span>
          <CommandShortcut>{readingSettings.hapticsEnabled ? 'On' : 'Off'}</CommandShortcut>
        </CommandItem>
      )}

      <CommandItem
        value="Check for Updates refresh app version reload pwa"
        keywords={tierKeywords ? [...tierKeywords, 'update', 'refresh', 'version'] : undefined}
        onSelect={() =>
          onRunAction(() => {
            if (!isCheckingUpdate) {
              void checkForAppUpdate()
            }
          })
        }
      >
        <RefreshCw
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground',
            isCheckingUpdate && 'animate-spin text-primary',
          )}
          aria-hidden="true"
        />
        <span>Check for Updates</span>
        {isCheckingUpdate && (
          <CommandShortcut>
            {updateStatus === 'update-ready' ? 'Updating…' : 'Checking…'}
          </CommandShortcut>
        )}
      </CommandItem>

      {onOpenFullSettings && (
        <CommandItem
          value="Open Full Settings account addons reading plan sync"
          onSelect={onOpenFullSettings}
        >
          <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Open Full Settings</span>
        </CommandItem>
      )}
    </>
  )
}

interface QuickPreferencesViewProps {
  isSearching: boolean
  onRunToggle: (action: () => void) => void
  onRunAction: (action: () => void) => void
  onOpenFullSettings: () => void
}

/**
 * Dedicated in-palette Quick Preferences subview (`mode === 'preferences'`).
 * Shows compact visual controls when unfiltered, and full granular filtering while typing.
 */
export function QuickPreferencesView({
  isSearching,
  onRunToggle,
  onRunAction,
  onOpenFullSettings,
}: QuickPreferencesViewProps) {
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()
  const updateStatus = useAppUpdateStatus()
  const isCheckingUpdate = updateStatus === 'checking' || updateStatus === 'update-ready'
  const isMobile = useIsMobile()

  if (isSearching) {
    return (
      <CommandGroup heading="Matching Preferences">
        <SearchablePreferenceItems
          onRunToggle={onRunToggle}
          onRunAction={onRunAction}
          onOpenFullSettings={onOpenFullSettings}
        />
      </CommandGroup>
    )
  }

  const currentBgLabel =
    BACKGROUND_EFFECT_OPTIONS.find((opt) => opt.value === readingSettings.backgroundEffect)?.label ??
    'Drift'
  const selectedReader: BsbPreviewReader =
    readingSettings.audioReader === 'hays' || readingSettings.audioReader === 'david'
      ? readingSettings.audioReader
      : 'souer'

  return (
    <>
      <CommandGroup heading="Appearance">
        <CommandItem
          value="Theme light dark system"
          onSelect={() => {
            const next = cycleNext(
              THEME_OPTIONS.map((o) => o.value),
              theme,
            )
            onRunToggle(() => setTheme(next))
          }}
        >
          {theme === 'dark' ? (
            <Moon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : theme === 'light' ? (
            <Sun className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span>Theme</span>
          <InlineOptionPills
            ariaLabel="Theme mode"
            options={THEME_OPTIONS}
            value={theme}
            onChange={(next) => onRunToggle(() => setTheme(next))}
          />
        </CommandItem>

        <div className="px-2 py-1.5" role="group" aria-label="Color palette">
          <div className="grid grid-cols-3 gap-1.5">
            {QUICK_COLOR_THEMES.map((id) => {
              const active = readingSettings.colorTheme === id
              const label = COLOR_PALETTE_LABELS[id]
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onRunToggle(() => void updateReadingSettings({ colorTheme: id }))
                  }
                  className={cn(
                    'flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border/75 bg-background/40 text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                  )}
                >
                  <ColorPaletteSwatch themeId={id} className="h-4 w-4" />
                  <span className="truncate">{label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <CommandItem
          value="Background ambient effect"
          onSelect={() => {
            const next = cycleNext(
              BACKGROUND_EFFECT_OPTIONS.map((o) => o.value),
              readingSettings.backgroundEffect,
            )
            onRunToggle(() => void updateReadingSettings({ backgroundEffect: next }))
          }}
        >
          <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Background</span>
          <CommandShortcut>{currentBgLabel}</CommandShortcut>
        </CommandItem>

        {readingSettings.backgroundEffect !== 'none' && (
          <CommandItem
            value="Animation Speed background motion"
            onSelect={() => {
              const next = cycleNext(
                BACKGROUND_SPEED_OPTIONS.map((o) => o.value),
                readingSettings.backgroundSpeed,
              )
              onRunToggle(() => void updateReadingSettings({ backgroundSpeed: next }))
            }}
          >
            <Wind className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Motion</span>
            <InlineOptionPills
              ariaLabel="Background animation speed"
              options={BACKGROUND_SPEED_OPTIONS}
              value={readingSettings.backgroundSpeed}
              onChange={(backgroundSpeed) =>
                onRunToggle(() => void updateReadingSettings({ backgroundSpeed }))
              }
            />
          </CommandItem>
        )}

        {isMobile && (
          <CommandItem
            value="Haptic Feedback"
            onSelect={() => {
              const next = !readingSettings.hapticsEnabled
              setHapticsEnabled(next)
              onRunToggle(() => void updateReadingSettings({ hapticsEnabled: next }))
            }}
          >
            <Vibrate className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Haptic Feedback</span>
            <CommandShortcut>{readingSettings.hapticsEnabled ? 'On' : 'Off'}</CommandShortcut>
          </CommandItem>
        )}
      </CommandGroup>

      <CommandSeparator />

      <CommandGroup heading="Reading">
        <CommandItem
          value="Font Size"
          onSelect={() => {
            const next = cycleNext(
              FONT_SIZE_OPTIONS.map((o) => o.value),
              readingSettings.fontSize,
            )
            onRunToggle(() => void updateReadingSettings({ fontSize: next }))
          }}
        >
          <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Font Size</span>
          <InlineOptionPills
            ariaLabel="Reading font size"
            options={FONT_SIZE_OPTIONS}
            value={readingSettings.fontSize}
            onChange={(fontSize) => onRunToggle(() => void updateReadingSettings({ fontSize }))}
          />
        </CommandItem>

        <CommandItem
          value="Line Spacing"
          onSelect={() => {
            const next = cycleNext(
              LINE_SPACING_OPTIONS.map((o) => o.value),
              readingSettings.lineSpacing,
            )
            onRunToggle(() => void updateReadingSettings({ lineSpacing: next }))
          }}
        >
          <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Spacing</span>
          <InlineOptionPills
            ariaLabel="Reading line spacing"
            options={LINE_SPACING_OPTIONS}
            value={readingSettings.lineSpacing}
            onChange={(lineSpacing) =>
              onRunToggle(() => void updateReadingSettings({ lineSpacing }))
            }
          />
        </CommandItem>

        <CommandItem
          value="Reading Font"
          onSelect={() => {
            const next = cycleNext(FONT_FAMILY_ORDER, readingSettings.fontFamily)
            onRunToggle(() => void updateReadingSettings({ fontFamily: next }))
          }}
        >
          <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Reading Font</span>
          <CommandShortcut>{FONT_FAMILY_LABELS[readingSettings.fontFamily]}</CommandShortcut>
        </CommandItem>

        <CommandItem
          value="Red Letters"
          onSelect={() =>
            onRunToggle(
              () => void updateReadingSettings({ redLetters: !readingSettings.redLetters }),
            )
          }
        >
          <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Red Letters</span>
          <CommandShortcut>{readingSettings.redLetters ? 'On' : 'Off'}</CommandShortcut>
        </CommandItem>

        <CommandItem
          value="Verse Numbers"
          onSelect={() =>
            onRunToggle(
              () =>
                void updateReadingSettings({
                  showVerseNumbers: !readingSettings.showVerseNumbers,
                }),
            )
          }
        >
          <Hash className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Verse Numbers</span>
          <CommandShortcut>{readingSettings.showVerseNumbers ? 'On' : 'Off'}</CommandShortcut>
        </CommandItem>

        <CommandItem
          value="Footnotes"
          onSelect={() =>
            onRunToggle(
              () =>
                void updateReadingSettings({
                  showFootnotes: !readingSettings.showFootnotes,
                }),
            )
          }
        >
          <Asterisk className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Footnotes</span>
          <CommandShortcut>{readingSettings.showFootnotes ? 'On' : 'Off'}</CommandShortcut>
        </CommandItem>
      </CommandGroup>

      <CommandSeparator />

      <CommandGroup heading="Audio">
        <CommandItem
          value="Audio Playback Speed"
          className="flex-wrap gap-y-2"
          onSelect={() => {
            const next = cycleNext(AUDIO_SPEED_OPTIONS, readingSettings.audioPlaybackRate)
            onRunToggle(() => void updateReadingSettings({ audioPlaybackRate: next }))
          }}
        >
          <Gauge className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Speed</span>
          <InlineOptionPills
            ariaLabel="Audio playback speed"
            options={AUDIO_SPEED_OPTIONS.map((rate) => ({ value: rate, label: `${rate}×` }))}
            value={readingSettings.audioPlaybackRate}
            onChange={(audioPlaybackRate) =>
              onRunToggle(() => void updateReadingSettings({ audioPlaybackRate }))
            }
          />
        </CommandItem>

        <CommandItem
          value="Audio Narrator"
          onSelect={() => {
            const next = cycleNext(BSB_PREVIEW_READERS, selectedReader)
            onRunToggle(() => void updateReadingSettings({ audioReader: next }))
          }}
        >
          <Volume2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Narrator</span>
          <CommandShortcut>{getAudioReaderLabel(selectedReader)}</CommandShortcut>
        </CommandItem>
      </CommandGroup>

      <CommandSeparator />

      <CommandGroup heading="App">
        <CommandItem
          value="Check for Updates"
          onSelect={() =>
            onRunAction(() => {
              if (!isCheckingUpdate) {
                void checkForAppUpdate()
              }
            })
          }
        >
          <RefreshCw
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground',
              isCheckingUpdate && 'animate-spin text-primary',
            )}
            aria-hidden="true"
          />
          <span>Check for Updates</span>
          {isCheckingUpdate && (
            <CommandShortcut>
              {updateStatus === 'update-ready' ? 'Updating…' : 'Checking…'}
            </CommandShortcut>
          )}
        </CommandItem>

        <CommandItem value="Open Full Settings" onSelect={onOpenFullSettings}>
          <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Open Full Settings</span>
        </CommandItem>
      </CommandGroup>
    </>
  )
}
