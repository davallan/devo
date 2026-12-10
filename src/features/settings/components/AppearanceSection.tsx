import { Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  usePreferences,
  type ColorTheme,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ThemeMode,
} from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const THEME_OPTIONS: ReadonlyArray<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]

const COLOR_PALETTES: ReadonlyArray<{
  id: ColorTheme
  label: string
  bg: string
  accent: string
}> = [
  { id: 'parchment', label: 'Parchment', bg: '#FAF8F5', accent: '#7C5338' },
  { id: 'sepia', label: 'Sepia', bg: '#F4ECD8', accent: '#6B4423' },
  { id: 'sage', label: 'Sage', bg: '#F4F7F4', accent: '#3B6248' },
  { id: 'slate', label: 'Slate', bg: '#F5F7FA', accent: '#36537A' },
  { id: 'midnight', label: 'Midnight', bg: '#000000', accent: '#9BB5E0' },
]

const FONT_FAMILIES: ReadonlyArray<{
  id: ReadingFontFamily
  label: string
  previewFont: string
}> = [
  {
    id: 'serif',
    label: 'Classic Serif',
    previewFont: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
  },
  {
    id: 'modern-serif',
    label: 'Modern Serif',
    previewFont: '"Literata", "Charter", Cambria, Georgia, serif',
  },
  {
    id: 'sans',
    label: 'Clean Sans',
    previewFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'mono',
    label: 'Monospace',
    previewFont: 'ui-monospace, "SF Mono", Menlo, monospace',
  },
]

const FONT_SIZES: ReadonlyArray<{ id: ReadingFontSize; label: string }> = [
  { id: 'sm', label: 'Small' },
  { id: 'base', label: 'Medium' },
  { id: 'lg', label: 'Large' },
  { id: 'xl', label: 'XL' },
]

const LINE_SPACINGS: ReadonlyArray<{ id: ReadingLineSpacing; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'normal', label: 'Normal' },
  { id: 'relaxed', label: 'Relaxed' },
]

function ToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string
  description?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 cursor-pointer">
      <div>
        <span className="text-sm">{label}</span>
        {description && <p className="text-[11px] text-muted-foreground">{description}</p>}
      </div>
      <Checkbox
        checked={checked}
        onCheckedChange={(val) => {
          hapticTap()
          onCheckedChange(Boolean(val))
        }}
      />
    </label>
  )
}

export function AppearanceSection() {
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Appearance</CardTitle>
        <CardDescription>Color scheme and scripture passage typography.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 divide-y divide-border">
        {/* Color Scheme */}
        <div className="space-y-4 pb-5">
          <div className="space-y-2">
            <span className="text-sm font-medium">Theme</span>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map(({ id, label, icon: Icon }) => (
                <Button
                  key={id}
                  type="button"
                  variant={theme === id ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    setTheme(id)
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-sm font-medium">Color Palette</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {COLOR_PALETTES.map(({ id, label, bg, accent }) => {
                const selected = readingSettings.colorTheme === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      void updateReadingSettings({ colorTheme: id })
                    }}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                      selected
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'hover:bg-accent/50 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      className="flex h-4 w-4 shrink-0 overflow-hidden rounded-full border border-black/15"
                      aria-hidden="true"
                    >
                      <span className="h-full w-1/2" style={{ backgroundColor: bg }} />
                      <span className="h-full w-1/2" style={{ backgroundColor: accent }} />
                    </span>
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Passage Typography & Display */}
        <div className="space-y-4 pt-5">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Reading Font</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FONT_FAMILIES.map(({ id, label, previewFont }) => {
                const selected = readingSettings.fontFamily === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      void updateReadingSettings({ fontFamily: id })
                    }}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 text-center transition-colors cursor-pointer',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'hover:bg-accent/50 text-foreground',
                    )}
                  >
                    <span className="text-sm font-semibold leading-tight" style={{ fontFamily: previewFont }}>
                      Aa
                    </span>
                    <span className="text-[11px] leading-tight opacity-90">{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-sm font-medium">Font Size</span>
            <div className="grid grid-cols-4 gap-2">
              {FONT_SIZES.map(({ id, label }) => (
                <Button
                  key={id}
                  type="button"
                  variant={readingSettings.fontSize === id ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    void updateReadingSettings({ fontSize: id })
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-sm font-medium">Line Spacing</span>
            <div className="grid grid-cols-3 gap-2">
              {LINE_SPACINGS.map(({ id, label }) => (
                <Button
                  key={id}
                  type="button"
                  variant={readingSettings.lineSpacing === id ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    void updateReadingSettings({ lineSpacing: id })
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <ToggleRow
              label="Show Verse Numbers"
              checked={readingSettings.showVerseNumbers}
              onCheckedChange={(showVerseNumbers) => void updateReadingSettings({ showVerseNumbers })}
            />
            <ToggleRow
              label="Red Letters"
              description="Highlights Words of Christ when present in passage markup"
              checked={readingSettings.redLetters}
              onCheckedChange={(redLetters) => void updateReadingSettings({ redLetters })}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
