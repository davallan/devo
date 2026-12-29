import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, ChevronDown, Pencil } from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PrayerActionMenuProps {
  prayerId: string
  canMoveUp: boolean
  canMoveDown: boolean
  onEditClick?: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => Promise<void>
}

/** Top-right dropdown menu for prayer cards (Edit, Move up/down, Hold to delete). */
export function PrayerActionMenu({
  prayerId,
  canMoveUp,
  canMoveDown,
  onEditClick,
  onMoveUp,
  onMoveDown,
  onDelete,
}: PrayerActionMenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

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
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const menuItemClassName =
    'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40'

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          hapticTap()
          setOpen((prev) => !prev)
        }}
        aria-label="Prayer options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
      >
        <ChevronDown
          className={cn('h-4 w-4 transition-transform duration-150', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Prayer actions"
          className="absolute right-0 top-full z-30 mt-1 w-40 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <Link
            to="/pray/$prayerId/edit"
            params={{ prayerId }}
            role="menuitem"
            onClick={() => {
              hapticTap()
              onEditClick?.()
              setOpen(false)
            }}
            className={menuItemClassName}
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Edit</span>
          </Link>

          <button
            type="button"
            role="menuitem"
            disabled={!canMoveUp}
            onClick={() => {
              hapticTap()
              onMoveUp()
              setOpen(false)
            }}
            className={menuItemClassName}
          >
            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Move up</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canMoveDown}
            onClick={() => {
              hapticTap()
              onMoveDown()
              setOpen(false)
            }}
            className={menuItemClassName}
          >
            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Move down</span>
          </button>

          <div className="my-1 border-t border-border/70" role="separator" />

          <HoldToDeleteButton
            ariaLabel="Hold for 3 seconds to delete prayer"
            onConfirm={async () => {
              await onDelete()
              setOpen(false)
            }}
            className="h-auto w-full justify-start rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-sm font-normal shadow-none hover:bg-destructive/10"
          />
        </div>
      )}
    </div>
  )
}
