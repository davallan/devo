import type React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PageHeader } from '@/components/shared/PageHeader'
import { useIsMobile } from '@/hooks/useIsMobile'
import { cn } from '@/lib/utils'

interface ViewportRect {
  top: number
  left: number
  width: number
  height: number
}

function readVisualViewport(): ViewportRect {
  const vv = window.visualViewport
  if (!vv) {
    return {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  }
  return {
    top: vv.offsetTop,
    left: vv.offsetLeft,
    width: vv.width,
    height: vv.height,
  }
}

interface PendingFocus {
  index: number
  selectionStart: number | null
  selectionEnd: number | null
}

interface AdaptiveFormProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, 'title' | 'children'> {
  /** Heading displayed at the top of the mobile portal */
  title?: string
  /** Optional subtitle displayed beneath the mobile portal heading */
  subtitle?: string
  /** Open in portal immediately on mobile (e.g. when triggered by an Add/Edit button) */
  defaultPortalOpen?: boolean
  /** Called when the mobile portal is dismissed via close button or Escape */
  onPortalClose?: () => void
  children:
    | React.ReactNode
    | ((ctx: { isPortal: boolean; closePortal: () => void }) => React.ReactNode)
}

/**
 * Form that renders inline on desktop and expands into a `visualViewport`-sized
 * React portal on mobile when interacted with so it fills the screen above the keyboard.
 */
export function AdaptiveForm({
  title,
  subtitle,
  defaultPortalOpen = false,
  onPortalClose,
  children,
  className,
  onSubmit,
  onFocusCapture,
  ...props
}: AdaptiveFormProps) {
  const isMobile = useIsMobile()
  const [portalOpen, setPortalOpen] = useState(defaultPortalOpen)
  const [viewport, setViewport] = useState<ViewportRect>(() =>
    typeof window === 'undefined'
      ? { top: 0, left: 0, width: 375, height: 667 }
      : readVisualViewport(),
  )

  const formRef = useRef<HTMLFormElement | null>(null)
  const pendingFocusRef = useRef<PendingFocus | null>(null)

  const isPortal = isMobile && portalOpen

  // Track visualViewport dimensions while portal is open (adapts to soft keyboard height)
  useEffect(() => {
    if (!isPortal) return

    let expandTimer: number | null = null
    let settleTimer: number | null = null

    const updateViewport = () => {
      const next = readVisualViewport()
      if (expandTimer !== null) {
        window.clearTimeout(expandTimer)
        expandTimer = null
      }

      setViewport((prev) => {
        // Defer expanding downward when the keyboard closes so bottom buttons
        // don't shift away from the user's finger before the click event fires.
        if (next.height > prev.height + 50) {
          expandTimer = window.setTimeout(() => {
            expandTimer = null
            setViewport(readVisualViewport())
          }, 120)
          return prev
        }
        return next
      })
    }

    const scheduleViewportSync = () => {
      updateViewport()
      if (settleTimer !== null) window.clearTimeout(settleTimer)
      // Some mobile browsers animate the soft keyboard without firing a final resize tick
      settleTimer = window.setTimeout(() => {
        settleTimer = null
        updateViewport()
      }, 250)
    }

    const vv = window.visualViewport
    vv?.addEventListener('resize', updateViewport)
    vv?.addEventListener('scroll', updateViewport)
    window.addEventListener('resize', updateViewport)
    window.addEventListener('orientationchange', scheduleViewportSync)
    document.addEventListener('focusin', scheduleViewportSync)

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPortalOpen(false)
        onPortalClose?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      if (expandTimer !== null) window.clearTimeout(expandTimer)
      if (settleTimer !== null) window.clearTimeout(settleTimer)
      vv?.removeEventListener('resize', updateViewport)
      vv?.removeEventListener('scroll', updateViewport)
      window.removeEventListener('resize', updateViewport)
      window.removeEventListener('orientationchange', scheduleViewportSync)
      document.removeEventListener('focusin', scheduleViewportSync)
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [isPortal, onPortalClose])

  // Restore focus & selection synchronously when transitioning inline -> portal
  useLayoutEffect(() => {
    if (!isPortal || !pendingFocusRef.current || !formRef.current) return
    const pending = pendingFocusRef.current
    pendingFocusRef.current = null

    const fields = formRef.current.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input, textarea',
    )
    const target = fields[pending.index]
    if (!target) return

    target.focus({ preventScroll: true })
    if (
      pending.selectionStart !== null &&
      pending.selectionEnd !== null &&
      typeof target.setSelectionRange === 'function'
    ) {
      try {
        target.setSelectionRange(pending.selectionStart, pending.selectionEnd)
      } catch {
        // Ignore input types that do not support selection ranges
      }
    }
  }, [isPortal])

  const handleFocusCapture = (e: React.FocusEvent<HTMLFormElement>) => {
    onFocusCapture?.(e)
    if (!isMobile || portalOpen) return

    const target = e.target
    if (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      formRef.current
    ) {
      const fields = Array.from(
        formRef.current.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
      )
      const index = fields.indexOf(target)
      if (index !== -1) {
        pendingFocusRef.current = {
          index,
          selectionStart: target.selectionStart,
          selectionEnd: target.selectionEnd,
        }
      }
    }

    setViewport(readVisualViewport())
    setPortalOpen(true)
  }

  const handleSubmit: React.ComponentProps<'form'>['onSubmit'] = (e) => {
    onSubmit?.(e)
    if (isPortal && !e.defaultPrevented) {
      setPortalOpen(false)
    }
  }

  const closePortal = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    setPortalOpen(false)
    onPortalClose?.()
  }

  const content = typeof children === 'function' ? children({ isPortal, closePortal }) : children

  const formElement = (
    <form
      ref={formRef}
      onFocusCapture={handleFocusCapture}
      onSubmit={handleSubmit}
      className={cn(
        isPortal ? 'flex min-h-0 flex-1 flex-col gap-3' : className,
      )}
      {...props}
    >
      {content}
    </form>
  )

  if (!isPortal) {
    return formElement
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Form'}
      onMouseDownCapture={(e) => {
        if (e.target instanceof HTMLElement && e.target.closest('button')) {
          e.preventDefault()
        }
      }}
      style={{
        top: `${viewport.top}px`,
        left: `${viewport.left}px`,
        width: `${viewport.width}px`,
        height: `${viewport.height}px`,
      }}
      className="fixed z-50 flex flex-col bg-background px-3 pt-safe pb-3"
    >
      <div className="shrink-0 pt-4">
        <PageHeader
          title={title ?? 'Edit'}
          subtitle={subtitle}
          onBack={closePortal}
          backLabel="Back"
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col pt-4">{formElement}</div>
    </div>,
    document.body,
  )
}
