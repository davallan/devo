import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const DEFAULT_ROW_WIDTHS = [
  { title: 'w-28', body1: 'w-full', body2: 'w-[78%]' },
  { title: 'w-36', body1: 'w-[94%]', body2: 'w-[64%]' },
  { title: 'w-24', body1: 'w-[96%]', body2: 'w-[70%]' },
  { title: 'w-32', body1: 'w-[90%]', body2: 'w-[58%]' },
] as const

interface ListRowsSkeletonProps {
  rows?: number
  showBody?: boolean
  label?: string
  className?: string
}

/** Layout-preserving skeleton card for list views (bookmarks, highlights, notes, prayers, history). */
export function ListRowsSkeleton({
  rows = 4,
  showBody = true,
  label = 'Loading…',
  className,
}: ListRowsSkeletonProps) {
  return (
    <Card role="status" aria-label={label} className={className}>
      <div aria-hidden="true" className="divide-y divide-border">
        {Array.from({ length: rows }, (_, idx) => {
          const spec = DEFAULT_ROW_WIDTHS[idx % DEFAULT_ROW_WIDTHS.length]
          return (
            <div key={idx} className="animate-pulse space-y-2 px-4 py-3.5 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div className={cn('h-4 rounded bg-muted', spec.title)} />
                <div className="h-3 w-14 shrink-0 rounded bg-muted/70" />
              </div>
              {showBody && (
                <div className="space-y-1.5">
                  <div className={cn('h-3.5 rounded bg-muted/80', spec.body1)} />
                  <div className={cn('h-3.5 rounded bg-muted/70', spec.body2)} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

interface PassageSkeletonProps {
  label?: string
  paragraphs?: number
  className?: string
}

/** Layout-preserving skeleton for Scripture passages and reflections. */
export function PassageSkeleton({
  label = 'Loading passage…',
  paragraphs = 3,
  className,
}: PassageSkeletonProps) {
  return (
    <div role="status" aria-label={label} className={cn('animate-pulse space-y-4 py-1', className)}>
      <div aria-hidden="true" className="space-y-4">
        {Array.from({ length: paragraphs }, (_, idx) => (
          <div key={idx} className="space-y-2">
            <div className="h-4 w-full rounded bg-muted/80" />
            <div className="h-4 w-[96%] rounded bg-muted/80" />
            <div className="h-4 w-[92%] rounded bg-muted/80" />
            <div className={cn('h-4 rounded bg-muted/70', idx % 2 === 0 ? 'w-[72%]' : 'w-[58%]')} />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Compact card-wrapped skeleton for single-entry pages like Today's Reflection. */
export function CardTextSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <Card role="status" aria-label={label}>
      <CardContent className="p-4 sm:p-5">
        <div aria-hidden="true" className="animate-pulse space-y-3">
          <div className="h-5 w-40 rounded bg-muted" />
          <div className="space-y-2">
            <div className="h-4 w-full rounded bg-muted/80" />
            <div className="h-4 w-[93%] rounded bg-muted/80" />
            <div className="h-4 w-[76%] rounded bg-muted/70" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
