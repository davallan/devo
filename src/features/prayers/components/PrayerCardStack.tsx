import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { PlayingCardsFan, Plus, RotateCcw } from 'lucide-react'
import { CardStack } from '@/components/shared/CardStack'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { StackCardLayout } from '@/components/shared/StackCardLayout'
import { Button } from '@/components/ui/button'
import { PrayerActionMenu } from '@/features/prayers/components/PrayerActionMenu'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

const STACK_RETURN_TARGET_KEY = 'devo:prayer_stack_return_target'

interface StackReturnTarget {
  prayerId: string
  index: number
}

function saveStackReturnTarget(prayerId: string, index: number): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(
      STACK_RETURN_TARGET_KEY,
      JSON.stringify({ prayerId, index } satisfies StackReturnTarget),
    )
  } catch {
    // Ignore storage errors
  }
}

function readInitialStackIndex(prayers: PrayerItem[]): number {
  if (typeof window === 'undefined' || prayers.length === 0) return 0
  try {
    const raw = window.sessionStorage.getItem(STACK_RETURN_TARGET_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as Partial<StackReturnTarget>
    if (typeof parsed.prayerId === 'string') {
      const matchIndex = prayers.findIndex((p) => p.id === parsed.prayerId)
      if (matchIndex !== -1) return matchIndex
    }
    if (typeof parsed.index === 'number' && Number.isInteger(parsed.index) && parsed.index >= 0) {
      return Math.min(parsed.index, prayers.length)
    }
    return 0
  } catch {
    return 0
  }
}

interface PrayerCardStackProps {
  prayers: PrayerItem[]
  onMovePrayer: (index: number, delta: -1 | 1) => void
  onDeletePrayer: (id: string) => Promise<void>
}

type StackEntry =
  | { type: 'prayer'; prayer: PrayerItem }
  | { type: 'prompt' }

export function PrayerCardStack({
  prayers,
  onMovePrayer,
  onDeletePrayer,
}: PrayerCardStackProps) {
  const [initialIndex] = useState(() => readInitialStackIndex(prayers))

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.removeItem(STACK_RETURN_TARGET_KEY)
      } catch {
        // Ignore storage errors
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const items: StackEntry[] = [
    ...prayers.map((prayer): StackEntry => ({ type: 'prayer', prayer })),
    { type: 'prompt' },
  ]

  return (
    <CardStack
      items={items}
      initialIndex={initialIndex}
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
            <div className="flex min-h-0 flex-1 flex-col gap-4">
              <div className="space-y-1">
                <span className="block text-xs font-medium uppercase tracking-wider text-primary">
                  Add Prayer
                </span>
                <h3 className="font-serif text-lg font-semibold text-foreground">
                  {prayers.length === 0
                    ? 'Add your first prayer'
                    : 'Add another prayer'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Write a new prayer to add it to your stack.
                </p>
              </div>

              <div className="flex flex-1 items-center justify-center rounded-xl border border-border/70 bg-secondary/60 p-6 text-center">
                <Button asChild onClick={() => hapticTap()}>
                  <Link to="/pray/new">
                    <Plus className="h-4 w-4" />
                    Add Prayer
                  </Link>
                </Button>
              </div>

              {prayers.length > 0 && (
                <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <PlayingCardsFan className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Swipe right to go back</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground sm:hidden"
                    onClick={resetToStart}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Start Over
                  </Button>
                </div>
              )}
            </div>
          )
        }

        const { prayer } = entry
        const formattedDate = formatShortDate(prayer.createdAt)
        return (
          <StackCardLayout
            eyebrow={prayer.title ? formattedDate : 'Prayer'}
            title={prayer.title || formattedDate}
            headerAction={
              <PrayerActionMenu
                prayerId={prayer.id}
                canMoveUp={index > 0}
                canMoveDown={index < prayers.length - 1}
                onEditClick={() => saveStackReturnTarget(prayer.id, index)}
                onMoveUp={() => onMovePrayer(index, -1)}
                onMoveDown={() => onMovePrayer(index, 1)}
                onDelete={() => onDeletePrayer(prayer.id)}
              />
            }
            index={index}
            total={prayers.length}
          >
            {prayer.body ? (
              <MarkdownContent>{prayer.body}</MarkdownContent>
            ) : (
              <p className="font-reading reading-size leading-relaxed text-muted-foreground">
                No additional notes.
              </p>
            )}
          </StackCardLayout>
        )
      }}
    />
  )
}
