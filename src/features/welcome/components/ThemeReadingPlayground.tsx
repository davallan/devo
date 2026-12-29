import { useState } from 'react'
import { Check, Moon, Sun } from 'lucide-react'
import { ColorPaletteSwatch } from '@/components/shared/PreferenceControls'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  COLOR_PALETTE_LABELS,
  FONT_FAMILY_LABELS,
  type ConcreteColorTheme,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
} from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type PreviewMode = 'light' | 'dark'

const MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<PreviewMode>> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const PALETTE_OPTIONS: ReadonlyArray<ConcreteColorTheme> = [
  'parchment',
  'sepia',
  'sage',
  'slate',
  'midnight',
]

const FONT_OPTIONS: ReadonlyArray<{
  id: ReadingFontFamily
  label: string
  previewFont: string
}> = [
  {
    id: 'serif',
    label: FONT_FAMILY_LABELS.serif,
    previewFont: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
  },
  {
    id: 'modern-serif',
    label: FONT_FAMILY_LABELS['modern-serif'],
    previewFont: '"Literata", "Charter", Cambria, Georgia, serif',
  },
  {
    id: 'editorial-serif',
    label: FONT_FAMILY_LABELS['editorial-serif'],
    previewFont: '"Newsreader", Georgia, serif',
  },
  {
    id: 'sans',
    label: FONT_FAMILY_LABELS.sans,
    previewFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'humanist-sans',
    label: FONT_FAMILY_LABELS['humanist-sans'],
    previewFont: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'dyslexic',
    label: FONT_FAMILY_LABELS.dyslexic,
    previewFont: '"Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'mono',
    label: FONT_FAMILY_LABELS.mono,
    previewFont: 'ui-monospace, "SF Mono", Menlo, monospace',
  },
]

const SIZE_OPTIONS: ReadonlyArray<SegmentedControlOption<ReadingFontSize>> = [
  { value: 'sm', label: 'Small' },
  { value: 'base', label: 'Medium' },
  { value: 'lg', label: 'Large' },
]

const SPACING_OPTIONS: ReadonlyArray<SegmentedControlOption<ReadingLineSpacing>> = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'relaxed', label: 'Relaxed' },
]

/**
 * Interactive sandbox on the Welcome page letting visitors try Devo's color palettes,
 * light/dark modes, reading fonts, sizing, spacing, and Scripture formatting live.
 */
export function ThemeReadingPlayground() {
  const [colorTheme, setColorTheme] = useState<ConcreteColorTheme>('parchment')
  const [mode, setMode] = useState<PreviewMode>('light')
  const [fontFamily, setFontFamily] = useState<ReadingFontFamily>('serif')
  const [fontSize, setFontSize] = useState<ReadingFontSize>('base')
  const [lineSpacing, setLineSpacing] = useState<ReadingLineSpacing>('normal')
  const [showVerseNumbers, setShowVerseNumbers] = useState(true)
  const [redLetters, setRedLetters] = useState(true)
  const [showFootnotes, setShowFootnotes] = useState(true)
  const [footnoteOpen, setFootnoteOpen] = useState(false)

  const effectiveDark = colorTheme === 'midnight' || mode === 'dark'

  const handleSelectPalette = (next: ConcreteColorTheme) => {
    hapticTap()
    setColorTheme(next)
    if (next === 'midnight') {
      setMode('dark')
    }
  }

  return (
    <section className="space-y-4">
      <div className="space-y-1 text-center">
        <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Tailored to how you read
        </h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          Try Devo’s color themes, fonts, and Scripture formatting right here. Signed-in accounts
          save each device’s preferences automatically.
        </p>
      </div>

      <Card className="overflow-hidden bg-card/90">
        <CardContent className="space-y-5 p-4 sm:p-6">
          {/* Live Scoped Theme & Typography Stage */}
          <div
            data-color-theme={colorTheme}
            className={cn(
              effectiveDark && 'dark',
              'rounded-xl border border-border bg-background p-3 text-foreground transition-colors duration-200 sm:p-4',
            )}
          >
            <div className="rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs transition-colors duration-200 sm:p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <h3 className="font-serif text-base font-semibold text-foreground sm:text-lg">
                    Matthew 11:28–30
                  </h3>
                  <p className="text-[11px] text-muted-foreground">Berean Standard Bible</p>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {COLOR_PALETTE_LABELS[colorTheme]} · {effectiveDark ? 'Dark' : 'Light'}
                </span>
              </div>

              <div
                className={cn(
                  'bible-passage',
                  `bible-font-${fontFamily}`,
                  `bible-size-${fontSize}`,
                  `bible-spacing-${lineSpacing}`,
                  !showVerseNumbers && 'bible-hide-verses',
                  !showFootnotes && 'bible-hide-footnotes',
                  redLetters && 'bible-red-letter',
                )}
              >
                <p className="!mb-0">
                  <span className="verse-num">28</span>
                  <span className="words-of-christ">
                    “Come to Me, all you who are weary and burdened, and I will give you rest.{' '}
                  </span>
                  <span className="verse-num">29</span>
                  <span className="words-of-christ">
                    Take My yoke upon you and learn from Me; for I am gentle and humble in heart,
                    and you will find rest for your souls.
                    <button
                      type="button"
                      className="footnote-marker"
                      aria-label="Toggle sample footnote a"
                      aria-expanded={footnoteOpen}
                      onClick={() => {
                        hapticTap()
                        setFootnoteOpen((prev) => !prev)
                      }}
                    >
                      a
                    </button>{' '}
                  </span>
                  <span className="verse-num">30</span>
                  <span className="words-of-christ">
                    For My yoke is easy and My burden is light.”
                  </span>
                </p>
              </div>

              {showFootnotes && footnoteOpen && (
                <p className="mt-3 border-t border-border pt-2.5 text-xs text-muted-foreground">
                  <span className="font-semibold text-primary">a.</span> Cf. Jeremiah 6:16 — “you
                  will find rest for your souls.”
                </p>
              )}
            </div>
          </div>

          {/* Interactive Controls */}
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Color Palette</span>
                {colorTheme !== 'midnight' && (
                  <SegmentedControl
                    layout="inline"
                    size="sm"
                    ariaLabel="Preview light or dark mode"
                    options={MODE_OPTIONS}
                    value={mode}
                    onChange={setMode}
                  />
                )}
              </div>

              <div
                role="radiogroup"
                aria-label="Preview color palette"
                className="grid grid-cols-5 gap-1.5 sm:gap-2"
              >
                {PALETTE_OPTIONS.map((id) => {
                  const selected = colorTheme === id
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectPalette(id)}
                      className={cn(
                        'flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1 py-2 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:justify-center sm:px-2 sm:py-2 sm:text-xs',
                        selected
                          ? 'border-primary bg-primary/10 font-medium text-foreground'
                          : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                      )}
                    >
                      <ColorPaletteSwatch themeId={id} />
                      <span className="max-w-full truncate">{COLOR_PALETTE_LABELS[id]}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-muted-foreground">Reading Font</span>
              <div className="flex flex-wrap gap-1.5">
                {FONT_OPTIONS.map(({ id, label, previewFont }) => {
                  const selected = fontFamily === id
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        hapticTap()
                        setFontFamily(id)
                      }}
                      className={cn(
                        'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                        selected
                          ? 'border-primary bg-primary/12 font-medium text-foreground'
                          : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="text-sm font-semibold leading-none"
                        style={{ fontFamily: previewFont }}
                      >
                        Aa
                      </span>
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SegmentedControl
                label="Font Size"
                size="sm"
                options={SIZE_OPTIONS}
                value={fontSize}
                onChange={setFontSize}
              />
              <SegmentedControl
                label="Line Spacing"
                size="sm"
                options={SPACING_OPTIONS}
                value={lineSpacing}
                onChange={setLineSpacing}
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-muted-foreground">
                Scripture Formatting
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      label: 'Verse Numbers',
                      active: showVerseNumbers,
                      toggle: () => setShowVerseNumbers((prev) => !prev),
                    },
                    {
                      label: 'Red Letters',
                      active: redLetters,
                      toggle: () => setRedLetters((prev) => !prev),
                    },
                    {
                      label: 'Footnotes',
                      active: showFootnotes,
                      toggle: () => {
                        setShowFootnotes((prev) => {
                          if (prev) setFootnoteOpen(false)
                          return !prev
                        })
                      },
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={opt.active}
                    onClick={() => {
                      hapticTap()
                      opt.toggle()
                    }}
                    className={cn(
                      'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                      opt.active
                        ? 'border-primary bg-primary/12 font-medium text-foreground'
                        : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                    )}
                  >
                    {opt.active && (
                      <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
