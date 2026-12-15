import type React from 'react'

interface StackCardLayoutProps {
  eyebrow: string
  title: string
  headerAction?: React.ReactNode
  children: React.ReactNode
  index: number
  total: number
  footerHint?: string
}

export function StackCardLayout({
  eyebrow,
  title,
  headerAction,
  children,
  index,
  total,
  footerHint = 'Swipe card to continue',
}: StackCardLayoutProps) {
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

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">{children}</div>
      </div>

      <div className="mt-4 flex items-center justify-between pt-2 text-xs text-muted-foreground">
        <span>{footerHint}</span>
        <span>
          {index + 1} / {total}
        </span>
      </div>
    </>
  )
}
