import { Link } from '@tanstack/react-router'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import type { ReflectionEntry } from '@/features/reflect/hooks/useReflections'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface RecentEntriesListProps {
  entries: ReflectionEntry[]
  todayKey: string
}

export function RecentEntriesList({ entries, todayKey }: RecentEntriesListProps) {
  if (entries.length === 0) return null

  return (
    <div className="space-y-2 pt-2">
      <h3 className="px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Recent Entries
      </h3>
      <div className="space-y-2">
        {entries.slice(0, 10).map((entry) => {
          const content = entry.body || entry.title
          return (
            <Link
              key={entry.dateKey}
              to="/reflect"
              search={{ date: entry.dateKey === todayKey ? undefined : entry.dateKey }}
              onClick={() => hapticTap()}
              className="block w-full rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50"
            >
              <span className="text-xs font-medium text-primary">
                {formatDisplayDate(parseDateKey(entry.dateKey))}
              </span>
              {content && (
                <MarkdownContent
                  compact
                  disableLinks
                  className="mt-1 line-clamp-2 text-xs text-muted-foreground"
                >
                  {content}
                </MarkdownContent>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
