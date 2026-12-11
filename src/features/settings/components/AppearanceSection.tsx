import { ColorPaletteSelector, ThemeSelector } from '@/components/shared/PreferenceControls'
import { ButtonGroup, type ButtonGroupOption } from '@/components/ui/button-group'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  usePreferences,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
} from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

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

const FONT_SIZES: ReadonlyArray<ButtonGroupOption<ReadingFontSize>> = [
  { value: 'sm', label: 'Small' },
  { value: 'base', label: 'Medium' },
  { value: 'lg', label: 'Large' },
  { value: 'xl', label: 'XL' },
]

const LINE_SPACINGS: ReadonlyArray<ButtonGroupOption<ReadingLineSpacing>> = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'relaxed', label: 'Relaxed' },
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
    <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 cursor-pointer">
      <div className="space-y-0.5">
        <span className="block text-sm">{label}</span>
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
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Appearance</CardTitle>
        <CardDescription>Color scheme and scripture passage typography.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {/* Color Scheme */}
        <div className="space-y-5 pb-5">
          <ThemeSelector />
          <ColorPaletteSelector />
        </div>

        {/* Passage Typography & Display */}
        <div className="space-y-5 pt-5">
          <div className="space-y-2.5">
            <span className="block text-sm font-medium leading-none">Reading Font</span>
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

          <ButtonGroup
            label="Font Size"
            options={FONT_SIZES}
            value={readingSettings.fontSize}
            onChange={(fontSize) => void updateReadingSettings({ fontSize })}
            columns={4}
          />

          <ButtonGroup
            label="Line Spacing"
            options={LINE_SPACINGS}
            value={readingSettings.lineSpacing}
            onChange={(lineSpacing) => void updateReadingSettings({ lineSpacing })}
            columns={3}
          />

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
