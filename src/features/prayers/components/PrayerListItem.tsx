import { Link } from '@tanstack/react-router'
import { GripVertical } from 'lucide-react'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { usePreferences } from '@/contexts/preferences-context'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PrayerListItemProps {
  item: PrayerItem
  showDragHandle: boolean
  isDragging: boolean
  hideBody?: boolean
  setRowRef: (el: HTMLDivElement | null) => void
  onDragPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void
  onDragPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void
  onDragPointerEnd: (e: React.PointerEvent<HTMLButtonElement>) => void
}

export function PrayerListItem({
  item,
  showDragHandle,
  isDragging,
  hideBody = false,
  setRowRef,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerEnd,
}: PrayerListItemProps) {
  const { readingSettings } = usePreferences()
  const formattedDate = formatShortDate(item.createdAt)
  const readingTextClass = cn(
    'font-reading text-muted-foreground',
    `esv-font-${readingSettings.fontFamily}`,
    `esv-size-${readingSettings.fontSize}`,
    `esv-spacing-${readingSettings.lineSpacing}`,
  )

  return (
    <div
      ref={setRowRef}
      className={cn(
        'px-4 py-3 transition-colors',
        isDragging && 'relative z-20 bg-accent/60 shadow-sm ring-1 ring-primary/40',
      )}
    >
      <div className="-mx-4 -my-3 flex items-stretch">
        {showDragHandle && (
          <button
            type="button"
            onPointerDown={onDragPointerDown}
            onPointerMove={onDragPointerMove}
            onPointerUp={onDragPointerEnd}
            onPointerCancel={onDragPointerEnd}
            className="flex touch-none items-center pl-2.5 pr-1 text-muted-foreground/60 hover:text-muted-foreground cursor-grab active:cursor-grabbing"
            aria-label="Drag to reorder prayer"
            title="Drag to reorder"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <Link
          to="/pray/$prayerId/edit"
          params={{ prayerId: item.id }}
          onClick={() => hapticTap()}
          className={cn(
            'min-w-0 flex-1 py-4 pr-4 sm:pr-5 transition-colors hover:bg-accent/40',
            showDragHandle ? 'pl-2' : 'px-4 sm:px-5',
          )}
        >
          <div className="min-w-0 space-y-2">
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                {item.title ? formattedDate : 'Prayer'}
              </p>
              <p className="font-reading text-lg font-medium leading-snug text-foreground">
                {item.title || formattedDate}
              </p>
            </div>
            {!hideBody && item.body && (
              <MarkdownContent className={readingTextClass}>
                {item.body}
              </MarkdownContent>
            )}
          </div>
        </Link>
      </div>
    </div>
  )
}
