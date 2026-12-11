import type React from 'react'

interface StackCardLayoutProps {
  eyebrow: string
  title: string
  children: React.ReactNode
  index: number
  total: number
  footerHint?: string
}

export function StackCardLayout({
  eyebrow,
  title,
  children,
  index,
  total,
  footerHint = 'Swipe card to continue',
}: StackCardLayoutProps) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col space-y-4">
        <div className="space-y-1 border-b pb-3">
          <p className="text-[11px] font-medium uppercase tracking-wider text-primary">{eyebrow}</p>
          <h3 className="font-reading text-xl font-medium leading-snug text-foreground">{title}</h3>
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
