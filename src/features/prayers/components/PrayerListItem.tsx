import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { PrayerActionMenu } from '@/features/prayers/components/PrayerActionMenu'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'

interface PrayerListItemProps {
  item: PrayerItem
  canMoveUp: boolean
  canMoveDown: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => Promise<void>
}

export function PrayerListItem({
  item,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onDelete,
}: PrayerListItemProps) {
  const formattedDate = formatShortDate(item.createdAt)

  return (
    <div className="px-4 py-4 sm:px-5">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
              {item.title ? formattedDate : 'Prayer'}
            </p>
            <p className="font-serif text-lg font-medium leading-snug text-foreground">
              {item.title || formattedDate}
            </p>
          </div>

          <PrayerActionMenu
            prayerId={item.id}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
            onDelete={onDelete}
          />
        </div>

        {item.body && (
          <MarkdownContent
            disableLinks
            className="font-reading text-sm leading-relaxed text-muted-foreground"
          >
            {item.body}
          </MarkdownContent>
        )}
      </div>
    </div>
  )
}
