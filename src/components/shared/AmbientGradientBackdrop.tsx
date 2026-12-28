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
  ColorPanels,
  GodRays,
  GrainGradient,
  MeshGradient,
  NeuroNoise,
  SmokeRing,
  Warp,
} from '@paper-design/shaders-react'
import {
  resolveEffectiveColorTheme,
  usePreferences,
  type BackgroundAnimationSpeed,
  type ConcreteColorTheme,
} from '@/contexts/preferences-context'
import { cn } from '@/lib/utils'

interface AmbientGradientBackdropProps {
  variant?: 'app' | 'overlay'
  paused?: boolean
  className?: string
}

type ActiveEffect = 'mesh' | 'smoke' | 'rays' | 'grain' | 'warp' | 'neuro' | 'panels'

interface PaperShaderMountLike {
  gl?: WebGL2RenderingContext | null
  program?: WebGLProgram | null
  canvasElement?: HTMLCanvasElement | null
  hasBeenDisposed?: boolean
  renderScale?: number
  parentWidth?: number
  parentHeight?: number
}

interface PaperShaderHostElement extends HTMLElement {
  paperShaderMount?: PaperShaderMountLike
}

const FAST_BASE_SPEED = { app: 0.9, overlay: 1.15 } as const
const SHADER_INIT_TIMEOUT_MS = 2500

const SPEED_SCALE: Record<BackgroundAnimationSpeed, number> = {
  off: 0,
  slow: 0.25,
  normal: 0.5,
  fast: 1,
}

const EFFECT_SPEED_MULTIPLIER: Record<ActiveEffect, number> = {
  mesh: 1,
  smoke: 2.2,
  rays: 2.2,
  grain: 1.1,
  warp: 1.4,
  neuro: 0.8,
  panels: 0.9,
}

const RANDOM_EFFECT_POOL: readonly ActiveEffect[] = [
  'mesh',
  'smoke',
  'rays',
  'grain',
  'warp',
  'neuro',
  'panels',
]
const SESSION_RANDOM_EFFECT: ActiveEffect =
  RANDOM_EFFECT_POOL[Math.floor(Math.random() * RANDOM_EFFECT_POOL.length)]

const THEME_MESH_COLORS: Record<ConcreteColorTheme, { light: string[]; dark: string[] }> = {
  parchment: {
    light: ['#FAF8F5', '#F4EFE8', '#EBE2D5', '#DFD0BE'],
    dark: ['#121110', '#1C1A17', '#2E2A24', '#4A3828'],
  },
  sepia: {
    light: ['#F4ECD8', '#ECE2CB', '#E2D4B7', '#D3C09B'],
    dark: ['#1A1612', '#241E18', '#382F26', '#543D28'],
  },
  sage: {
    light: ['#F4F7F4', '#EAEFE9', '#DDE7DF', '#C9DACD'],
    dark: ['#101512', '#18201B', '#28352D', '#2F4A39'],
  },
  slate: {
    light: ['#F5F7FA', '#EBF0F6', '#DFE6F0', '#CCD9EA'],
    dark: ['#0F141C', '#171F2B', '#263142', '#2E405B'],
  },
  midnight: {
    light: ['#000000', '#06070A', '#10131C', '#1B2436'],
    dark: ['#000000', '#06070A', '#10131C', '#1B2436'],
  },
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

function isShaderContextAlive(host: PaperShaderHostElement | null): boolean {
  const mount = host?.paperShaderMount
  if (!mount || mount.hasBeenDisposed) return false

  const { gl, program, canvasElement } = mount
  if (!gl || !program || !canvasElement || !canvasElement.isConnected) return false
  if (gl.isContextLost()) return false

  try {
    return Boolean(gl.getProgramParameter(program, gl.LINK_STATUS))
  } catch {
    return false
  }
}

function isShaderMountReady(host: PaperShaderHostElement | null): boolean {
  if (!isShaderContextAlive(host)) return false
  const mount = host?.paperShaderMount
  if (!mount?.canvasElement) return false

  const { canvasElement, renderScale, parentWidth, parentHeight } = mount
  if (canvasElement.width <= 0 || canvasElement.height <= 0) return false
  if (typeof parentWidth === 'number' && parentWidth <= 0) return false
  if (typeof parentHeight === 'number' && parentHeight <= 0) return false
  if (typeof renderScale === 'number' && !Number.isFinite(renderScale)) return false

  return true
}

interface ShaderErrorBoundaryProps {
  onError: () => void
  children: ReactNode
}

interface ShaderErrorBoundaryState {
  hasError: boolean
}

class ShaderErrorBoundary extends Component<ShaderErrorBoundaryProps, ShaderErrorBoundaryState> {
  state: ShaderErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ShaderErrorBoundaryState {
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

interface ShaderBackdropInstanceProps {
  effect: ActiveEffect
  colors: string[]
  isDark: boolean
  isOverlay: boolean
  paused: boolean
  resolvedColorTheme: ConcreteColorTheme
  speed: number
  frame: number
  className?: string
}

function ShaderBackdropInstance({
  effect,
  colors,
  isDark,
  isOverlay,
  paused,
  resolvedColorTheme,
  speed,
  frame,
  className,
}: ShaderBackdropInstanceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const statusRef = useRef(status)

  useEffect(() => {
    statusRef.current = status
  }, [status])

  const markFailed = useCallback(() => {
    statusRef.current = 'failed'
    setStatus('failed')
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    let verifyRafId: number | null = null
    let timeoutId: number | null = null
    let boundCanvas: HTMLCanvasElement | null = null

    const findHost = () =>
      container.querySelector<PaperShaderHostElement>('[data-paper-shader]') ??
      (container.firstElementChild as PaperShaderHostElement | null)

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      if (disposed || findHost()?.paperShaderMount?.hasBeenDisposed) return
      markFailed()
    }

    const handleContextCreationError = () => {
      if (!disposed) markFailed()
    }

    const bindCanvasListeners = (canvas: HTMLCanvasElement | null) => {
      if (canvas === boundCanvas) return
      if (boundCanvas) {
        boundCanvas.removeEventListener('webglcontextlost', handleContextLost)
        boundCanvas.removeEventListener('webglcontextcreationerror', handleContextCreationError)
      }
      boundCanvas = canvas
      if (boundCanvas) {
        boundCanvas.addEventListener('webglcontextlost', handleContextLost)
        boundCanvas.addEventListener('webglcontextcreationerror', handleContextCreationError)
      }
    }

    const inspectMount = () => {
      if (disposed || statusRef.current === 'failed') return
      const host = findHost()
      const canvas = host?.paperShaderMount?.canvasElement ?? container.querySelector('canvas')
      bindCanvasListeners(canvas)

      if (statusRef.current === 'ready') {
        if (!isShaderContextAlive(host)) {
          markFailed()
        }
        return
      }

      if (isShaderMountReady(host) && verifyRafId === null) {
        verifyRafId = window.requestAnimationFrame(() => {
          verifyRafId = null
          if (disposed || statusRef.current !== 'loading') return
          if (isShaderMountReady(findHost())) {
            statusRef.current = 'ready'
            setStatus('ready')
          }
        })
      }
    }

    const scheduleInitTimeout = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId)
      if (document.hidden) {
        timeoutId = null
        return
      }
      timeoutId = window.setTimeout(() => {
        timeoutId = null
        if (disposed || statusRef.current !== 'loading') return
        if (document.hidden) return
        const host = findHost()
        if (isShaderMountReady(host)) {
          statusRef.current = 'ready'
          setStatus('ready')
        } else {
          markFailed()
        }
      }, SHADER_INIT_TIMEOUT_MS)
    }

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (disposed || statusRef.current !== 'loading') return
      const reasonText =
        event.reason instanceof Error
          ? event.reason.message
          : typeof event.reason === 'string'
            ? event.reason
            : ''
      if (reasonText.includes('Paper Shaders')) {
        event.preventDefault()
        markFailed()
      }
    }

    const handleVisibilityChange = () => {
      if (disposed || document.visibilityState !== 'visible') return
      if (statusRef.current === 'loading') {
        scheduleInitTimeout()
      }
      window.requestAnimationFrame(() => {
        if (!disposed) inspectMount()
      })
    }

    const mutationObserver = new MutationObserver(() => {
      inspectMount()
    })
    mutationObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-paper-shader', 'width', 'height'],
    })

    const pollInterval = window.setInterval(() => {
      if (statusRef.current !== 'loading') {
        window.clearInterval(pollInterval)
        return
      }
      inspectMount()
    }, 120)

    scheduleInitTimeout()
    window.addEventListener('unhandledrejection', handleUnhandledRejection)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    inspectMount()

    return () => {
      disposed = true
      if (verifyRafId !== null) window.cancelAnimationFrame(verifyRafId)
      if (timeoutId !== null) window.clearTimeout(timeoutId)
      window.clearInterval(pollInterval)
      mutationObserver.disconnect()
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      bindCanvasListeners(null)
    }
  }, [markFailed])

  if (status === 'failed') {
    if (!isOverlay) return null
    return (
      <div
        aria-hidden="true"
        className={cn('pointer-events-none absolute inset-0 bg-background', className)}
      />
    )
  }

  const commonProps = {
    speed,
    frame,
    minPixelRatio: 1,
    maxPixelCount: 640 * 480,
    className: 'h-full w-full',
    style: { width: '100%', height: '100%' },
  }

  const targetOpacityClass = isOverlay
    ? paused
      ? 'opacity-60 dark:opacity-45'
      : 'opacity-90 dark:opacity-75'
    : resolvedColorTheme === 'midnight'
      ? 'opacity-45'
      : 'opacity-70 dark:opacity-55'

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-0 overflow-hidden transition-opacity duration-700',
        isOverlay ? 'absolute' : 'fixed -z-10',
        status === 'ready' ? targetOpacityClass : 'opacity-0',
        className,
      )}
    >
      <ShaderErrorBoundary onError={markFailed}>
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
            scale={isOverlay ? 1.3 : 1.4}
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
            scale={isOverlay ? 1.15 : 1.25}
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
            scale={isOverlay ? 1.1 : 1.2}
          />
        ) : effect === 'neuro' ? (
          <NeuroNoise
            {...commonProps}
            colorBack={colors[0]}
            colorMid={colors[2]}
            colorFront={colors[3]}
            brightness={isDark ? 0.08 : 0.14}
            contrast={isDark ? 0.25 : 0.2}
            scale={isOverlay ? 0.95 : 1.05}
          />
        ) : effect === 'panels' ? (
          <ColorPanels
            {...commonProps}
            fit="cover"
            colorBack={colors[0]}
            colors={[colors[1], colors[2], colors[3], colors[2]]}
            angle1={0.35}
            angle2={0.35}
            length={2.2}
            edges={false}
            blur={0.55}
            fadeIn={1}
            fadeOut={0.45}
            gradient={0.7}
            density={1.6}
            rotation={270}
            scale={isOverlay ? 1.4 : 1.6}
          />
        ) : (
          <MeshGradient
            {...commonProps}
            colors={colors}
            distortion={isOverlay ? 0.85 : 0.75}
            swirl={isOverlay ? 0.28 : 0.22}
            scale={isOverlay ? 1.1 : 1.15}
          />
        )}
      </ShaderErrorBoundary>
    </div>
  )
}

/**
 * Hardware-accelerated WebGL gradient backdrop powered by `@paper-design/shaders-react`,
 * synchronized to the active theme palette, background style/speed preference, and `prefers-reduced-motion`.
 * Gracefully falls back to the active theme's solid background if WebGL or shader initialization fails.
 */
export function AmbientGradientBackdrop({
  variant = 'app',
  paused = false,
  className,
}: AmbientGradientBackdropProps) {
  const { theme, readingSettings } = usePreferences()
  const [webGlSupported] = useState(checkWebGl2Support)
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  )
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    const darkMq = window.matchMedia('(prefers-color-scheme: dark)')
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onDarkChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
    darkMq.addEventListener('change', onDarkChange)
    motionMq.addEventListener('change', onMotionChange)
    return () => {
      darkMq.removeEventListener('change', onDarkChange)
      motionMq.removeEventListener('change', onMotionChange)
    }
  }, [])

  const systemOrManualDark = theme === 'dark' || (theme === 'system' && systemDark)
  const resolvedColorTheme = resolveEffectiveColorTheme(
    readingSettings.colorTheme,
    systemOrManualDark,
  )
  const isDark = resolvedColorTheme === 'midnight' || systemOrManualDark

  const colors = useMemo(
    () => THEME_MESH_COLORS[resolvedColorTheme][isDark ? 'dark' : 'light'],
    [resolvedColorTheme, isDark],
  )

  const isOverlay = variant === 'overlay'
  const effect =
    readingSettings.backgroundEffect === 'none'
      ? isOverlay
        ? 'mesh'
        : 'none'
      : readingSettings.backgroundEffect === 'random'
        ? SESSION_RANDOM_EFFECT
        : readingSettings.backgroundEffect

  if (effect === 'none') return null

  if (!webGlSupported) {
    if (!isOverlay) return null
    return (
      <div
        aria-hidden="true"
        className={cn('pointer-events-none absolute inset-0 bg-background', className)}
      />
    )
  }

  const fastSpeed = isOverlay ? FAST_BASE_SPEED.overlay : FAST_BASE_SPEED.app
  const baseSpeed =
    reducedMotion || paused ? 0 : fastSpeed * SPEED_SCALE[readingSettings.backgroundSpeed]
  const speed = baseSpeed * EFFECT_SPEED_MULTIPLIER[effect]
  const frame = speed === 0 ? 12 : 0

  return (
    <ShaderBackdropInstance
      key={effect}
      effect={effect}
      colors={colors}
      isDark={isDark}
      isOverlay={isOverlay}
      paused={paused}
      resolvedColorTheme={resolvedColorTheme}
      speed={speed}
      frame={frame}
      className={className}
    />
  )
}
