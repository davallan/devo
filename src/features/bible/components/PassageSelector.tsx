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
      ? 'sm:grid-cols-1'
      : passages.length === 2 || passages.length === 4
        ? 'sm:grid-cols-2'
        : 'sm:grid-cols-3'

  return (
    <div className={cn('grid grid-cols-1 gap-2', gridColsClass)}>
      {passages.map((p) => {
        const isSelected = activePassageId === p.id
        const isDone = showCompletion && completedIds.includes(p.id)
        const hasBookmark = Boolean(bookmarkedPassageIds?.has(p.id))
        return (
          <div
            key={p.id}
            className={cn(
              'flex items-center justify-between gap-2 rounded-xl border transition-colors',
              showCompletion && 'pr-3.5',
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
                'min-w-0 flex-1 cursor-pointer py-2.5 pl-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                showCompletion ? 'rounded-l-xl' : 'rounded-xl pr-3.5',
              )}
            >
              <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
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
              <Checkbox
                checked={isDone}
                onCheckedChange={() => {
                  hapticTap()
                  onTogglePassage(p.id)
                }}
                aria-label={`Mark ${p.reference} as read`}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
