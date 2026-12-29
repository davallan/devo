import type React from 'react'
import { useState } from 'react'
import { PlayingCardsFan } from 'lucide-react'
import { ScrollOverflowIndicator } from '@/components/shared/ScrollOverflowIndicator'
import { useHasMoreBelow } from '@/hooks/useHasMoreBelow'

interface StackCardLayoutProps {
  eyebrow: string
  title: string
  headerAction?: React.ReactNode
  children: React.ReactNode
  index: number
  total: number
  footerHint?: React.ReactNode
}

export function StackCardLayout({
  eyebrow,
  title,
  headerAction,
  children,
  index,
  total,
  footerHint,
}: StackCardLayoutProps) {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const hasMoreBelow = useHasMoreBelow(scrollEl)

  const defaultFooterHint = (
    <span className="inline-flex items-center gap-1.5">
      <PlayingCardsFan className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Swipe to proceed</span>
    </span>
  )

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col space-y-4">
        <div className="flex items-start justify-between gap-2 border-b pb-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">{eyebrow}</p>
            <h3 className="font-serif text-xl font-medium leading-snug text-foreground">{title}</h3>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>

        <div className="relative min-h-0 flex-1">
          <div ref={setScrollEl} className="h-full overflow-y-auto pr-1">
            {children}
          </div>
          <ScrollOverflowIndicator visible={hasMoreBelow} fadeClassName="from-card via-card/85" />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between pt-2 text-xs text-muted-foreground">
        <span>{footerHint ?? defaultFooterHint}</span>
        <span>
          {index + 1} / {total}
        </span>
      </div>
    </>
  )
}
