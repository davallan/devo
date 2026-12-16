import { useEffect, useMemo, useState } from 'react'
import { GodRays, MeshGradient, SmokeRing } from '@paper-design/shaders-react'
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

const FAST_BASE_SPEED = { app: 0.9, overlay: 1.15 } as const

const SPEED_SCALE: Record<BackgroundAnimationSpeed, number> = {
  off: 0,
  slow: 0.25,
  normal: 0.5,
  fast: 1,
}

const EFFECT_SPEED_MULTIPLIER = {
  mesh: 1,
  smoke: 2.2,
  rays: 2.2,
} as const

const RANDOM_EFFECT_POOL = ['mesh', 'smoke', 'rays'] as const
const SESSION_RANDOM_EFFECT =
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

function checkWebGl2Support(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/**
 * Hardware-accelerated WebGL gradient backdrop powered by `@paper-design/shaders-react`,
 * synchronized to the active theme palette, background style/speed preference, and `prefers-reduced-motion`.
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

  if (!webGlSupported || effect === 'none') return null

  const fastSpeed = isOverlay ? FAST_BASE_SPEED.overlay : FAST_BASE_SPEED.app
  const baseSpeed = reducedMotion || paused ? 0 : fastSpeed * SPEED_SCALE[readingSettings.backgroundSpeed]
  const speed = baseSpeed * EFFECT_SPEED_MULTIPLIER[effect]
  const frame = speed === 0 ? 12 : 0

  const commonProps = {
    speed,
    frame,
    minPixelRatio: 1,
    maxPixelCount: 640 * 480,
    className: 'h-full w-full',
    style: { width: '100%', height: '100%' },
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-0 overflow-hidden transition-opacity duration-1000',
        isOverlay ? 'absolute' : 'fixed -z-10',
        isOverlay
          ? paused
            ? 'opacity-60 dark:opacity-45'
            : 'opacity-90 dark:opacity-75'
          : resolvedColorTheme === 'midnight'
            ? 'opacity-45'
            : 'opacity-70 dark:opacity-55',
        className,
      )}
    >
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
      ) : (
        <MeshGradient
          {...commonProps}
          colors={colors}
          distortion={isOverlay ? 0.85 : 0.75}
          swirl={isOverlay ? 0.28 : 0.22}
          scale={isOverlay ? 1.1 : 1.15}
        />
      )}
    </div>
  )
}
