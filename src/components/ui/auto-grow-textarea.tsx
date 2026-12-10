import * as React from 'react'
import { useLayoutEffect, useRef } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/** Textarea that automatically grows and shrinks to fit its text content. */
export function AutoGrowTextarea({
  value,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const borderOffset = el.offsetHeight - el.clientHeight
    el.style.height = `${el.scrollHeight + borderOffset}px`
  }, [value])

  return (
    <Textarea
      ref={ref}
      value={value}
      className={cn('resize-none overflow-hidden', className)}
      {...props}
    />
  )
}
