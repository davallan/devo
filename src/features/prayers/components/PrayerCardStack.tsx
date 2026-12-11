import { Link } from '@tanstack/react-router'
import { Plus, RotateCcw } from 'lucide-react'
import { CardStack } from '@/components/shared/CardStack'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { StackCardLayout } from '@/components/shared/StackCardLayout'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/contexts/preferences-context'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PrayerCardStackProps {
  prayers: PrayerItem[]
}

type StackEntry =
  | { type: 'prayer'; prayer: PrayerItem }
  | { type: 'prompt' }

export function PrayerCardStack({ prayers }: PrayerCardStackProps) {
  const { readingSettings } = usePreferences()
  const readingTextClass = cn(
    'font-reading text-muted-foreground',
    `esv-font-${readingSettings.fontFamily}`,
    `esv-size-${readingSettings.fontSize}`,
    `esv-spacing-${readingSettings.lineSpacing}`,
  )
  const items: StackEntry[] = [
    ...prayers.map((prayer): StackEntry => ({ type: 'prayer', prayer })),
    { type: 'prompt' },
  ]

  return (
    <CardStack
      items={items}
      getKey={(entry) => (entry.type === 'prayer' ? entry.prayer.id : 'add-prayer-prompt')}
      isDraggable={(entry) => entry.type === 'prayer'}
      statusLabel={(idx) =>
        idx >= prayers.length ? 'New Prayer' : `${idx + 1} of ${prayers.length}`
      }
      renderEndAction={({ resetToStart }) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={resetToStart}
          disabled={prayers.length === 0}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Start Over
        </Button>
      )}
      renderCard={(entry, index, { resetToStart }) => {
        if (entry.type === 'prompt') {
          return (
            <div className="flex min-h-0 flex-1 flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-primary">
                    Add Prayer
                  </span>
                  {prayers.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground"
                      onClick={resetToStart}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Start over
                    </Button>
                  )}
                </div>
                <h3 className="font-serif text-lg font-semibold text-foreground">
                  {prayers.length === 0
                    ? 'Lift up your first prayer'
                    : 'Add another prayer request'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Write a new prayer to add it to your stack.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center gap-3 py-6 text-center">
                <Button asChild onClick={() => hapticTap()}>
                  <Link to="/pray/new">
                    <Plus className="h-4 w-4" />
                    Add Prayer
                  </Link>
                </Button>
              </div>
            </div>
          )
        }

        const { prayer } = entry
        const formattedDate = formatShortDate(prayer.createdAt)
        return (
          <StackCardLayout
            eyebrow={prayer.title ? formattedDate : 'Prayer'}
            title={prayer.title || formattedDate}
            index={index}
            total={prayers.length}
          >
            {prayer.body ? (
              <MarkdownContent className={readingTextClass}>
                {prayer.body}
              </MarkdownContent>
            ) : (
              <p className={readingTextClass}>No additional notes.</p>
            )}
          </StackCardLayout>
        )
      }}
    />
  )
}
