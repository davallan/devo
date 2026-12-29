import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import {
  GodRays,
  GrainGradient,
  MeshGradient,
  NeuroNoise,
  SmokeRing,
  Warp,
} from '@paper-design/shaders-react'
import {
  AlignCenter,
  AlignLeft,
  BookmarkPlus,
  Check,
  Download,
  Loader2,
  Moon,
  Share2,
  Shuffle,
  Sun,
  Trash2,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  FONT_FAMILY_LABELS,
  resolveEffectiveColorTheme,
  usePreferences,
  type ReadingFontFamily,
} from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import {
  clearVerseImageDraft,
  DEFAULT_SAMPLE_VERSE,
  deleteVerseImageConfig,
  loadSavedVerseImageConfigs,
  readVerseImageDraft,
  resolveVerseImagePalette,
  saveVerseImageConfig,
  VERSE_IMAGE_ASPECT_RATIOS,
  VERSE_IMAGE_BACKGROUND_OPTIONS,
  VERSE_IMAGE_FONT_SPECS,
  VERSE_IMAGE_THEME_OPTIONS,
  type SavedVerseImageConfig,
  type VerseImageAlignment,
  type VerseImageAspectRatio,
  type VerseImageBackgroundEffect,
  type VerseImageConfig,
  type VerseImageMode,
} from '@/features/bible/lib/verseImageConfig'
import {
  buildVerseImageFilename,
  downloadVerseImageBlob,
  ensureVerseImageFontLoaded,
  exportVerseImagePngBlob,
  renderVerseImageToCanvas,
} from '@/features/bible/lib/verseImageRenderer'
import { useFormReturnNavigation } from '@/hooks/useFormReturnNavigation'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<VerseImageMode>> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const ASPECT_OPTIONS: ReadonlyArray<SegmentedControlOption<VerseImageAspectRatio>> = [
  { value: 'square', label: '1:1' },
  { value: 'portrait', label: '4:5' },
  { value: 'story', label: '9:16' },
  { value: 'landscape', label: '16:9' },
]

const ALIGNMENT_OPTIONS: ReadonlyArray<SegmentedControlOption<VerseImageAlignment>> = [
  { value: 'center', label: 'Center', icon: AlignCenter },
  { value: 'left', label: 'Left', icon: AlignLeft },
]

const FONT_OPTIONS: ReadonlyArray<ReadingFontFamily> = [
  'serif',
  'modern-serif',
  'editorial-serif',
  'sans',
  'humanist-sans',
  'dyslexic',
  'mono',
]

const WEBGL_EXPORT_CONTEXT_ATTRS: WebGLContextAttributes = {
  preserveDrawingBuffer: true,
}

let cachedWebGl2Support: boolean | null = null

function checkWebGl2Support(): boolean {
  if (cachedWebGl2Support !== null) return cachedWebGl2Support
  if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') {
    cachedWebGl2Support = false
    return false
  }
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) {
      cachedWebGl2Support = false
      return false
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    cachedWebGl2Support = true
    return true
  } catch {
    cachedWebGl2Support = false
    return false
  }
}

interface ShaderErrorBoundaryProps {
  onError: () => void
  children: ReactNode
}

class StaticShaderErrorBoundary extends Component<
  ShaderErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError()
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

interface StaticShaderBackdropProps {
  effect: Exclude<VerseImageBackgroundEffect, 'solid'>
  colors: [string, string, string, string]
  isDark: boolean
  frameSeed: number
  onCanvasReady: (canvas: HTMLCanvasElement | null) => void
}

/**
 * Renders a single static (`speed={0}`) frame of Devo's `@paper-design/shaders-react` backdrop
 * with `preserveDrawingBuffer: true` so Canvas 2D can composite it directly into the preview
 * and full-resolution PNG export without running any animation loop.
 */
function StaticShaderBackdrop({
  effect,
  colors,
  isDark,
  frameSeed,
  onCanvasReady,
}: StaticShaderBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [failed, setFailed] = useState(false)

  const handleShaderError = useCallback(() => {
    setFailed(true)
    onCanvasReady(null)
  }, [onCanvasReady])

  useEffect(() => {
    if (failed) {
      onCanvasReady(null)
      return
    }
    const container = containerRef.current
    if (!container) return

    let cancelled = false
    let raf1: number | null = null
    let raf2: number | null = null
    let attempts = 0

    const capture = () => {
      if (cancelled) return
      const canvas = container.querySelector('canvas')
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            if (!cancelled) onCanvasReady(canvas)
          })
        })
        return
      }
      if (attempts < 20) {
        attempts += 1
        raf1 = window.requestAnimationFrame(capture)
      } else {
        onCanvasReady(null)
      }
    }

    capture()

    return () => {
      cancelled = true
      if (raf1 !== null) window.cancelAnimationFrame(raf1)
      if (raf2 !== null) window.cancelAnimationFrame(raf2)
    }
  }, [effect, colors, isDark, frameSeed, failed, onCanvasReady])

  if (failed) return null

  const commonProps = {
    speed: 0,
    frame: frameSeed,
    minPixelRatio: 2,
    maxPixelCount: 1080 * 1080,
    webGlContextAttributes: WEBGL_EXPORT_CONTEXT_ATTRS,
    className: 'h-full w-full',
    style: { width: '100%', height: '100%' },
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 opacity-0"
    >
      <StaticShaderErrorBoundary onError={handleShaderError}>
        {effect === 'smoke' ? (
          <SmokeRing
            {...commonProps}
            colorBack={colors[0]}
            colors={[colors[3], colors[2], colors[1]]}
            radius={0.52}
            thickness={0.8}
            innerShape={0.85}
            noiseScale={1.8}
            noiseIterations={4}
            scale={1.3}
          />
        ) : effect === 'rays' ? (
          <GodRays
            {...commonProps}
            fit="cover"
            originY={0}
            colorBack={colors[0]}
            colorBloom={colors[2]}
            colors={[colors[2], colors[3], colors[3]]}
            offsetY={-0.6}
            density={0.42}
            spotty={0.55}
            midSize={0.32}
            midIntensity={0.5}
            intensity={isDark ? 0.78 : 0.62}
            bloom={isDark ? 0.45 : 0}
          />
        ) : effect === 'grain' ? (
          <GrainGradient
            {...commonProps}
            colorBack={colors[0]}
            colors={[colors[1], colors[2], colors[3]]}
            shape="wave"
            softness={0.75}
            intensity={isDark ? 0.38 : 0.3}
            noise={0.32}
            scale={1.15}
          />
        ) : effect === 'warp' ? (
          <Warp
            {...commonProps}
            colors={colors}
            proportion={0.45}
            softness={1}
            distortion={0.22}
            swirl={0.65}
            swirlIterations={6}
            shape="edge"
            shapeScale={0.55}
            scale={1.1}
          />
        ) : effect === 'neuro' ? (
          <NeuroNoise
            {...commonProps}
            colorBack={colors[0]}
            colorMid={colors[2]}
            colorFront={colors[3]}
            brightness={isDark ? 0.08 : 0.14}
            contrast={isDark ? 0.25 : 0.2}
            scale={0.95}
          />
        ) : (
          <MeshGradient
            {...commonProps}
            colors={colors}
            distortion={0.85}
            swirl={0.28}
            scale={1.1}
          />
        )}
      </StaticShaderErrorBoundary>
    </div>
  )
}

function getInitialBackgroundEffect(
  pref: string,
): VerseImageBackgroundEffect {
  if (
    pref === 'mesh' ||
    pref === 'smoke' ||
    pref === 'rays' ||
    pref === 'grain' ||
    pref === 'warp' ||
    pref === 'neuro'
  ) {
    return pref
  }
  return pref === 'none' ? 'solid' : 'mesh'
}

export function VerseImageStudioPage() {
  const { theme, readingSettings } = usePreferences()
  const { showToast } = useToast()
  const { goBackFromForm } = useFormReturnNavigation('/bible')
  const [webGlSupported] = useState(checkWebGl2Support)

  const [config, setConfig] = useState<VerseImageConfig>(() => {
    const draft = readVerseImageDraft()
    if (draft) clearVerseImageDraft()

    const prefersDark =
      theme === 'dark' ||
      (theme === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)
    const colorTheme = resolveEffectiveColorTheme(readingSettings.colorTheme, prefersDark)
    const mode: VerseImageMode = colorTheme === 'midnight' || prefersDark ? 'dark' : 'light'

    return {
      text: draft?.text || DEFAULT_SAMPLE_VERSE.text,
      reference: draft?.reference || DEFAULT_SAMPLE_VERSE.reference,
      colorTheme,
      mode,
      backgroundEffect: getInitialBackgroundEffect(readingSettings.backgroundEffect),
      frameSeed: 12000,
      fontFamily: readingSettings.fontFamily,
      aspectRatio: 'square',
      alignment: 'center',
      framed: true,
      showAttribution: true,
    }
  })

  const [savedConfigs, setSavedConfigs] = useState<SavedVerseImageConfig[]>(() =>
    loadSavedVerseImageConfigs(),
  )
  const [justSaved, setJustSaved] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [shaderTick, setShaderTick] = useState(0)

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const shaderCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const palette = useMemo(
    () => resolveVerseImagePalette(config.colorTheme, config.mode),
    [config.colorTheme, config.mode],
  )
  const aspectSpec = VERSE_IMAGE_ASPECT_RATIOS[config.aspectRatio]

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
    if (typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false
    try {
      return navigator.canShare({
        files: [new File([''], 'verse.png', { type: 'image/png' })],
      })
    } catch {
      return false
    }
  }, [])

  const handleShaderCanvasReady = useCallback((canvas: HTMLCanvasElement | null) => {
    shaderCanvasRef.current = canvas
    setShaderTick((t) => t + 1)
  }, [])

  // Keep the WYSIWYG Canvas 2D preview synced whenever config, fonts, or static shader frame update
  useEffect(() => {
    let cancelled = false
    const draw = async () => {
      await ensureVerseImageFontLoaded(config.fontFamily)
      if (cancelled || !previewCanvasRef.current) return
      const shaderEl =
        config.backgroundEffect !== 'solid' && webGlSupported ? shaderCanvasRef.current : null
      renderVerseImageToCanvas(previewCanvasRef.current, config, shaderEl)
    }
    void draw()
    return () => {
      cancelled = true
    }
  }, [config, shaderTick, webGlSupported])

  const updateConfig = (patch: Partial<VerseImageConfig>) => {
    setJustSaved(false)
    setConfig((prev) => {
      const next = { ...prev, ...patch }
      if (next.colorTheme === 'midnight') {
        next.mode = 'dark'
      }
      if (next.backgroundEffect === 'solid') {
        shaderCanvasRef.current = null
      }
      return next
    })
  }

  const handleSaveConfig = () => {
    hapticSuccess()
    const next = saveVerseImageConfig(config)
    setSavedConfigs(next)
    setJustSaved(true)
    showToast({ message: 'Design configuration saved locally' })
  }

  const handleDownload = async () => {
    if (exporting) return
    hapticTap()
    setExporting(true)
    try {
      const shaderEl =
        config.backgroundEffect !== 'solid' && webGlSupported ? shaderCanvasRef.current : null
      const blob = await exportVerseImagePngBlob(config, shaderEl)
      const filename = buildVerseImageFilename(config.reference, config.colorTheme)
      downloadVerseImageBlob(blob, filename)
      hapticSuccess()
      showToast({ message: 'Verse image downloaded' })
    } catch {
      showToast({
        message: 'Could not generate image. Please try again.',
        variant: 'destructive',
      })
    } finally {
      setExporting(false)
    }
  }

  const handleShare = async () => {
    if (exporting || !canShareFiles) return
    hapticTap()
    setExporting(true)
    try {
      const shaderEl =
        config.backgroundEffect !== 'solid' && webGlSupported ? shaderCanvasRef.current : null
      const blob = await exportVerseImagePngBlob(config, shaderEl)
      const filename = buildVerseImageFilename(config.reference, config.colorTheme)
      const file = new File([blob], filename, { type: 'image/png' })
      await navigator.share({
        title: config.reference || 'Scripture Verse',
        files: [file],
      })
      hapticSuccess()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      showToast({
        message: 'Could not share image. Try Download instead.',
        variant: 'destructive',
      })
    } finally {
      setExporting(false)
    }
  }

  const handleLoadSaved = (saved: SavedVerseImageConfig) => {
    hapticTap()
    setConfig({
      text: saved.text,
      reference: saved.reference,
      colorTheme: saved.colorTheme,
      mode: saved.colorTheme === 'midnight' ? 'dark' : saved.mode,
      backgroundEffect: saved.backgroundEffect,
      frameSeed: saved.frameSeed,
      fontFamily: saved.fontFamily,
      aspectRatio: saved.aspectRatio,
      alignment: saved.alignment,
      framed: saved.framed,
      showAttribution: saved.showAttribution,
    })
    setJustSaved(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDeleteSaved = (id: string) => {
    hapticTap()
    setSavedConfigs(deleteVerseImageConfig(id))
  }

  const previewMaxWidthClass =
    config.aspectRatio === 'story'
      ? 'max-w-[260px] sm:max-w-[290px]'
      : config.aspectRatio === 'portrait'
        ? 'max-w-[320px] sm:max-w-[360px]'
        : config.aspectRatio === 'square'
          ? 'max-w-[380px] sm:max-w-[420px]'
          : 'max-w-full'

  return (
    <div className="space-y-5 pt-safe pb-6 sm:pt-0">
      <PageHeader
        title="Verse Image"
        subtitle="Generated locally in your browser"
        onBack={() => goBackFromForm()}
        backLabel="Back"
      />

      {/* Live WYSIWYG Preview Stage */}
      <div className="space-y-3">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/75 bg-muted/35 p-3 sm:p-5">
          <div
            className={cn(
              'relative w-full overflow-hidden rounded-xl shadow-lg ring-1 ring-black/10 dark:ring-white/10',
              previewMaxWidthClass,
            )}
            style={{ aspectRatio: `${aspectSpec.width} / ${aspectSpec.height}` }}
          >
            {webGlSupported && config.backgroundEffect !== 'solid' && (
              <StaticShaderBackdrop
                key={`${config.backgroundEffect}:${config.aspectRatio}`}
                effect={config.backgroundEffect}
                colors={palette.meshColors}
                isDark={palette.isDark}
                frameSeed={config.frameSeed}
                onCanvasReady={handleShaderCanvasReady}
              />
            )}
            <canvas
              ref={previewCanvasRef}
              aria-label={`Preview of verse image for ${config.reference || 'Scripture passage'}`}
              className="relative z-10 block h-full w-full"
            />
          </div>
          <p className="mt-2.5 text-[11px] tabular-nums text-muted-foreground">
            {aspectSpec.width} × {aspectSpec.height} px · PNG
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            disabled={exporting || !config.text.trim()}
            onClick={() => void handleDownload()}
            className="min-w-0 flex-1 gap-1.5 whitespace-nowrap"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span>Download</span>
          </Button>
          {canShareFiles && (
            <Button
              type="button"
              variant="outline"
              disabled={exporting || !config.text.trim()}
              onClick={() => void handleShare()}
              className="shrink-0 gap-1.5 whitespace-nowrap"
            >
              <Share2 className="h-4 w-4 shrink-0" />
              <span>Share</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={!config.text.trim()}
            onClick={handleSaveConfig}
            className="shrink-0 gap-1.5 whitespace-nowrap"
            title="Save configuration locally"
          >
            {justSaved ? (
              <Check className="h-4 w-4 shrink-0 text-primary" />
            ) : (
              <BookmarkPlus className="h-4 w-4 shrink-0" />
            )}
            <span>{justSaved ? 'Saved' : 'Save'}</span>
          </Button>
        </div>
      </div>

      {/* Theme & Unanimated Background Controls */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Theme &amp; Backdrop</span>
            {config.colorTheme !== 'midnight' && (
              <SegmentedControl
                layout="inline"
                size="sm"
                ariaLabel="Image color mode"
                options={MODE_OPTIONS}
                value={config.mode}
                onChange={(mode) => updateConfig({ mode })}
              />
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="Color theme"
            className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-5"
          >
            {VERSE_IMAGE_THEME_OPTIONS.map((opt) => {
              const p = resolveVerseImagePalette(opt.value, config.mode)
              const selected = config.colorTheme === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    hapticTap()
                    updateConfig({ colorTheme: opt.value })
                  }}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs transition-colors',
                    selected
                      ? 'border-primary bg-primary/10 font-medium text-foreground'
                      : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-black/15 shadow-xs dark:border-white/20"
                    style={{
                      background: `linear-gradient(135deg, ${p.meshColors[0]} 35%, ${p.meshColors[3]} 100%)`,
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.primary }}
                    />
                  </span>
                  <span className="truncate">{opt.label}</span>
                </button>
              )
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Background Pattern (Static)
              </span>
              {config.backgroundEffect !== 'solid' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    updateConfig({
                      frameSeed: Math.round(config.frameSeed + 3500 + Math.random() * 9500),
                    })
                  }}
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Shuffle</span>
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VERSE_IMAGE_BACKGROUND_OPTIONS.map((opt) => {
                const selected = config.backgroundEffect === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      hapticTap()
                      updateConfig({ backgroundEffect: opt.value })
                    }}
                    className={cn(
                      'cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors',
                      selected
                        ? 'border-primary bg-primary/12 font-medium text-foreground'
                        : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Layout & Typography Controls */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SegmentedControl
              label="Aspect Ratio"
              size="sm"
              options={ASPECT_OPTIONS}
              value={config.aspectRatio}
              onChange={(aspectRatio) => updateConfig({ aspectRatio })}
            />
            <SegmentedControl
              label="Text Alignment"
              size="sm"
              options={ALIGNMENT_OPTIONS}
              value={config.alignment}
              onChange={(alignment) => updateConfig({ alignment })}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium leading-none">Typography</span>
            <div className="flex flex-wrap gap-1.5">
              {FONT_OPTIONS.map((font) => {
                const selected = config.fontFamily === font
                return (
                  <button
                    key={font}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      hapticTap()
                      updateConfig({ fontFamily: font })
                    }}
                    style={{ fontFamily: VERSE_IMAGE_FONT_SPECS[font].stack }}
                    className={cn(
                      'cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                      selected
                        ? 'border-primary bg-primary/12 font-medium text-foreground'
                        : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {FONT_FAMILY_LABELS[font]}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2">
              <span className="text-xs font-medium">Editorial border</span>
              <Checkbox
                checked={config.framed}
                onCheckedChange={(val) => {
                  hapticTap()
                  updateConfig({ framed: Boolean(val) })
                }}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2">
              <span className="text-xs font-medium">BSB attribution</span>
              <Checkbox
                checked={config.showAttribution}
                onCheckedChange={(val) => {
                  hapticTap()
                  updateConfig({ showAttribution: Boolean(val) })
                }}
              />
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Passage Text & Reference */}
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <span className="block text-sm font-medium leading-none">Passage</span>
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="verse-image-reference" className="text-xs text-muted-foreground">
                Reference
              </label>
              <Input
                id="verse-image-reference"
                value={config.reference}
                onChange={(e) => updateConfig({ reference: e.target.value })}
                placeholder="e.g. Psalm 23:1–3"
                maxLength={80}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="verse-image-text" className="text-xs text-muted-foreground">
                Verse text
              </label>
              <textarea
                id="verse-image-text"
                rows={4}
                value={config.text}
                onChange={(e) => updateConfig({ text: e.target.value })}
                placeholder="Enter Scripture text…"
                className="flex min-h-[96px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Saved Local Configurations */}
      {savedConfigs.length > 0 && (
        <Card>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Saved Configurations</span>
                <Badge variant="secondary" className="text-[11px] tabular-nums">
                  {savedConfigs.length}
                </Badge>
              </div>
              <span className="text-[11px] text-muted-foreground">Stored on this device</span>
            </div>

            <div className="divide-y divide-border/70 rounded-xl border border-border/70">
              {savedConfigs.map((item) => {
                const p = resolveVerseImagePalette(item.colorTheme, item.mode)
                const bgLabel =
                  VERSE_IMAGE_BACKGROUND_OPTIONS.find((b) => b.value === item.backgroundEffect)
                    ?.label ?? item.backgroundEffect
                const ratioLabel = VERSE_IMAGE_ASPECT_RATIOS[item.aspectRatio].ratioLabel
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 px-3 py-2.5 first:rounded-t-xl last:rounded-b-xl"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSaved(item)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left transition-opacity hover:opacity-80"
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/15 dark:border-white/15"
                        style={{
                          background: `linear-gradient(135deg, ${p.meshColors[0]} 25%, ${p.meshColors[3]} 100%)`,
                        }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.primary }}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-serif text-sm font-semibold text-foreground">
                          {item.reference || 'Untitled Verse'}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{item.text}</p>
                        <p className="mt-0.5 text-[11px] capitalize text-muted-foreground/80">
                          {item.colorTheme} · {p.isDark ? 'Dark' : 'Light'} · {bgLabel} ·{' '}
                          {ratioLabel}
                        </p>
                      </div>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteSaved(item.id)}
                      aria-label={`Delete saved configuration for ${item.reference || 'verse'}`}
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
