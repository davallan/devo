import { Bookmark } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageSelectorProps {
  passages: DailyReading['passages']
  activePassageId: string
  completedIds: string[]
  bookmarkedPassageIds?: ReadonlySet<string>
  showCompletion?: boolean
  onSelectPassage: (id: string) => void
  onTogglePassage: (id: string) => void
}

export function PassageSelector({
  passages,
  activePassageId,
  completedIds,
  bookmarkedPassageIds,
  showCompletion = true,
  onSelectPassage,
  onTogglePassage,
}: PassageSelectorProps) {
  const gridColsClass =
    passages.length <= 1
      ? 'grid-cols-1'
      : passages.length === 2 || passages.length === 4
        ? 'grid-cols-2'
        : 'grid-cols-2 sm:grid-cols-3'

  return (
    <div className={cn('grid gap-2', gridColsClass)}>
      {passages.map((p, idx) => {
        const isSelected = activePassageId === p.id
        const isDone = showCompletion && completedIds.includes(p.id)
        const hasBookmark = Boolean(bookmarkedPassageIds?.has(p.id))
        const spanFullOnMobile = passages.length === 3 && idx === 2
        return (
          <div
            key={p.id}
            className={cn(
              'flex items-stretch justify-between rounded-xl border transition-colors',
              spanFullOnMobile && 'col-span-2 sm:col-span-1',
              isSelected
                ? 'border-primary bg-[color-mix(in_srgb,var(--primary)_7%,var(--card))] shadow-xs'
                : 'bg-card hover:bg-[color-mix(in_srgb,var(--accent)_50%,var(--card))]',
            )}
          >
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                hapticTap()
                onSelectPassage(p.id)
              }}
              className={cn(
                'min-w-0 flex-1 cursor-pointer py-2 pl-3 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:py-2.5 sm:pl-3.5',
                showCompletion ? 'rounded-l-xl' : 'rounded-xl pr-3.5',
              )}
            >
              <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:text-[11px]">
                <span className="truncate">{p.label}</span>
                {hasBookmark && (
                  <Bookmark
                    className="h-3 w-3 shrink-0 fill-current text-primary"
                    aria-label="Contains bookmarked chapter"
                  />
                )}
              </p>
              <p className={cn('truncate text-sm font-medium', isDone && 'opacity-60')}>
                {p.reference}
              </p>
            </button>
            {showCompletion && (
              <div
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return
                  hapticTap()
                  onTogglePassage(p.id)
                }}
                className="flex min-h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-r-xl border-l border-border/50 transition-colors hover:bg-accent/50 sm:w-11"
              >
                <Checkbox
                  checked={isDone}
                  onCheckedChange={() => {
                    hapticTap()
                    onTogglePassage(p.id)
                  }}
                  aria-label={`Mark ${p.reference} as read`}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
