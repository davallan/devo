import { Checkbox } from '@/components/ui/checkbox'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageSelectorProps {
  passages: DailyReading['passages']
  activePassageId: string
  completedIds: string[]
  onSelectPassage: (id: string) => void
  onTogglePassage: (id: string) => void
}

export function PassageSelector({
  passages,
  activePassageId,
  completedIds,
  onSelectPassage,
  onTogglePassage,
}: PassageSelectorProps) {
  const gridColsClass =
    passages.length <= 1
      ? 'sm:grid-cols-1'
      : passages.length === 2
        ? 'sm:grid-cols-2'
        : passages.length === 4
          ? 'sm:grid-cols-2 md:grid-cols-4'
          : 'sm:grid-cols-3'

  return (
    <div className={cn('grid grid-cols-1 gap-2', gridColsClass)}>
      {passages.map((p) => {
        const isSelected = activePassageId === p.id
        const isDone = completedIds.includes(p.id)
        return (
          <div
            key={p.id}
            onClick={() => {
              hapticTap()
              onSelectPassage(p.id)
            }}
            className={cn(
              'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer',
              isSelected
                ? 'border-primary bg-primary/5 shadow-xs'
                : 'bg-card hover:bg-accent/50',
            )}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {p.label}
              </p>
              <p className={cn('truncate text-sm font-medium', isDone && 'line-through opacity-60')}>
                {p.reference}
              </p>
            </div>
            <div
              onClick={(e) => {
                e.stopPropagation()
              }}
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
          </div>
        )
      })}
    </div>
  )
}
