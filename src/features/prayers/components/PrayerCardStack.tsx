import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown, Pencil, Plus, RotateCcw } from 'lucide-react'
import { CardStack } from '@/components/shared/CardStack'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { StackCardLayout } from '@/components/shared/StackCardLayout'
import { Button } from '@/components/ui/button'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface PrayerCardStackProps {
  prayers: PrayerItem[]
}

type StackEntry =
  | { type: 'prayer'; prayer: PrayerItem }
  | { type: 'prompt' }

function PrayerCardMenu({ prayerId }: { prayerId: string }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className="relative"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => {
          hapticTap()
          setOpen((prev) => !prev)
        }}
        aria-label="Prayer options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ChevronDown className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Prayer actions"
          className="absolute right-0 top-full z-30 mt-1 w-32 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <Link
            to="/pray/$prayerId/edit"
            params={{ prayerId }}
            role="menuitem"
            onClick={() => {
              hapticTap()
              setOpen(false)
            }}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Edit</span>
          </Link>
        </div>
      )}
    </div>
  )
}

export function PrayerCardStack({ prayers }: PrayerCardStackProps) {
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
                <div className="flex justify-center sm:hidden">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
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
            headerAction={<PrayerCardMenu prayerId={prayer.id} />}
            index={index}
            total={prayers.length}
          >
            {prayer.body ? (
              <MarkdownContent className="font-reading text-sm leading-relaxed text-muted-foreground">
                {prayer.body}
              </MarkdownContent>
            ) : (
              <p className="font-reading text-sm leading-relaxed text-muted-foreground">
                No additional notes.
              </p>
            )}
          </StackCardLayout>
        )
      }}
    />
  )
}
