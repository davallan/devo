import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { useIsMobile } from '@/hooks/useIsMobile'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

interface ViewportRect {
  top: number
  left: number
  width: number
  height: number | null
}

function readVisualViewport(): ViewportRect {
  const vv = window.visualViewport
  if (!vv) {
    return {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: null,
    }
  }
  // When visualViewport is noticeably shorter than innerHeight (iOS Safari or resizes-visual),
  // use its exact pixel height. Otherwise let CSS 100dvh / keyboard-inset-height size it natively.
  const isVisualShrunk = vv.height < window.innerHeight - 20
  return {
    top: vv.offsetTop,
    left: vv.offsetLeft,
    width: vv.width,
    height: isVisualShrunk ? vv.height : null,
  }
}

interface AdaptiveFormProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, 'title' | 'children'> {
  title: string
  subtitle?: string
  headerActions?: React.ReactNode
  onBack: () => void
  backLabel?: string
  containerClassName?: string
  children: React.ReactNode | ((ctx: { isMobileLayout: boolean }) => React.ReactNode)
}

/**
 * Form page layout that renders inside a Card on desktop and as a
 * `visualViewport`-sized full-screen flex container on mobile so inputs
 * and actions stay above the soft keyboard without using a React portal.
 */
export function AdaptiveForm({
  title,
  subtitle,
  headerActions,
  onBack,
  backLabel = 'Back',
  containerClassName,
  children,
  className,
  onFocusCapture,
  ...props
}: AdaptiveFormProps) {
  const isMobile = useIsMobile()
  const [viewport, setViewport] = useState<ViewportRect>(() =>
    typeof window === 'undefined'
      ? { top: 0, left: 0, width: 375, height: null }
      : readVisualViewport(),
  )

  const viewportRef = useRef<ViewportRect>(viewport)
  const onBackRef = useRef(onBack)

  useEffect(() => {
    viewportRef.current = viewport
  }, [viewport])

  useEffect(() => {
    onBackRef.current = onBack
  }, [onBack])

  const expandTimerRef = useRef<number | null>(null)
  const settleTimersRef = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current)
      expandTimerRef.current = null
    }
    for (const id of settleTimersRef.current) {
      window.clearTimeout(id)
    }
    settleTimersRef.current = []
  }, [])

  const updateViewport = useCallback(() => {
    const next = readVisualViewport()
    const prev = viewportRef.current
    const prevH = prev.height ?? window.innerHeight
    const nextH = next.height ?? window.innerHeight
    if (nextH > prevH + 50) {
      if (expandTimerRef.current === null) {
        expandTimerRef.current = window.setTimeout(() => {
          expandTimerRef.current = null
          const settled = readVisualViewport()
          viewportRef.current = settled
          setViewport(settled)
        }, 120)
      }
      return
    }
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current)
      expandTimerRef.current = null
    }
    if (
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.height === next.height
    ) {
      return
    }
    viewportRef.current = next
    setViewport(next)
  }, [])

  const scheduleViewportSync = useCallback(() => {
    updateViewport()
    for (const id of settleTimersRef.current) {
      window.clearTimeout(id)
    }
    settleTimersRef.current = [50, 150, 350, 600].map((delay) =>
      window.setTimeout(updateViewport, delay),
    )
  }, [updateViewport])

  useEffect(() => {
    if (!isMobile) return

    const rafId = window.requestAnimationFrame(() => {
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0)
      }
      scheduleViewportSync()
    })

    const vv = window.visualViewport
    vv?.addEventListener('resize', updateViewport)
    vv?.addEventListener('scroll', updateViewport)
    window.addEventListener('resize', updateViewport)
    window.addEventListener('orientationchange', scheduleViewportSync)
    document.addEventListener('focusin', scheduleViewportSync)
    document.addEventListener('focusout', scheduleViewportSync)

    const unlockScroll = lockBodyScroll()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (e.key === 'Escape') {
        onBackRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.cancelAnimationFrame(rafId)
      clearTimers()
      vv?.removeEventListener('resize', updateViewport)
      vv?.removeEventListener('scroll', updateViewport)
      window.removeEventListener('resize', updateViewport)
      window.removeEventListener('orientationchange', scheduleViewportSync)
      document.removeEventListener('focusin', scheduleViewportSync)
      document.removeEventListener('focusout', scheduleViewportSync)
      window.removeEventListener('keydown', onKeyDown)
      unlockScroll()
    }
  }, [isMobile, clearTimers, scheduleViewportSync, updateViewport])

  const content =
    typeof children === 'function' ? children({ isMobileLayout: isMobile }) : children

  const formElement = (
    <form
      autoComplete="off"
      onFocusCapture={(e) => {
        onFocusCapture?.(e)
        if (isMobile) scheduleViewportSync()
      }}
      className={cn(isMobile ? 'flex min-h-0 flex-1 flex-col gap-3' : className)}
      {...props}
    >
      {content}
    </form>
  )

  if (isMobile) {
    return (
      <div
        onMouseDownCapture={(e) => {
          if (e.target instanceof Element && e.target.closest('button')) {
            e.preventDefault()
          }
        }}
        style={{
          top: `${viewport.top}px`,
          left: `${viewport.left}px`,
          width: `${viewport.width}px`,
          height:
            viewport.height !== null
              ? `${viewport.height}px`
              : 'calc(100dvh - env(keyboard-inset-height, 0px))',
        }}
        className={cn(
          'fixed z-40 flex flex-col overflow-hidden bg-background px-2.5 pt-safe pb-3',
          containerClassName,
        )}
      >
        <div className="shrink-0 pt-4">
          <PageHeader
            title={title}
            subtitle={subtitle}
            actions={headerActions}
            onBack={onBack}
            backLabel={backLabel}
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col pt-4">{formElement}</div>
      </div>
    )
  }

  return (
    <div className={cn('space-y-4', containerClassName)}>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={headerActions}
        onBack={onBack}
        backLabel={backLabel}
      />

      <Card>
        <CardContent className="p-2.5 sm:p-3">{formElement}</CardContent>
      </Card>
    </div>
  )
}
