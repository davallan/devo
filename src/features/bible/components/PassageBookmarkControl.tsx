import { useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ChapterRef } from '@/features/bible/data/readingPlan'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageBookmarkControlProps {
  chapters: readonly ChapterRef[]
  isBookmarked: (bookId: string, chapter: number) => boolean
  onToggleChapter: (chapter: ChapterRef) => Promise<void> | void
}

/**
 * Chapter bookmark control for passage card headers.
 * - Single-chapter passages toggle directly with one tap.
 * - Multi-chapter passages open a popover checklist showing each chapter's bookmark state.
 */
export function PassageBookmarkControl({
  chapters,
  isBookmarked,
  onToggleChapter,
}: PassageBookmarkControlProps) {
  const chaptersKey = chapters.map((ch) => `${ch.bookId}:${ch.chapter}`).join(',')
  const [open, setOpen] = useState(false)
  const [prevChaptersKey, setPrevChaptersKey] = useState(chaptersKey)
  if (prevChaptersKey !== chaptersKey) {
    setPrevChaptersKey(chaptersKey)
    if (open) setOpen(false)
  }

  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (chapters.length === 0) return null

  if (chapters.length === 1) {
    const ch = chapters[0]!
    const saved = isBookmarked(ch.bookId, ch.chapter)
    const refLabel = `${ch.book} ${ch.chapter}`
    return (
      <Button
        type="button"
        variant={saved ? 'secondary' : 'ghost'}
        size="sm"
        className="h-9 w-9 shrink-0 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
        onClick={() => {
          hapticTap()
          void onToggleChapter(ch)
        }}
        aria-label={saved ? `Remove bookmark for ${refLabel}` : `Bookmark ${refLabel}`}
        aria-pressed={saved}
      >
        <Bookmark className={cn('h-3.5 w-3.5', saved && 'fill-current text-primary')} />
        <span className="hidden sm:inline">{saved ? 'Saved' : 'Bookmark'}</span>
      </Button>
    )
  }

  const bookmarkedCount = chapters.reduce(
    (count, ch) => count + (isBookmarked(ch.bookId, ch.chapter) ? 1 : 0),
    0,
  )
  const hasAnySaved = bookmarkedCount > 0
  const allSaved = bookmarkedCount === chapters.length
  const desktopLabel = !hasAnySaved
    ? 'Bookmark'
    : allSaved
      ? 'Saved'
      : `${bookmarkedCount}/${chapters.length}`

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant={hasAnySaved || open ? 'secondary' : 'ghost'}
        size="sm"
        className="h-9 w-9 shrink-0 gap-1 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
        onClick={() => {
          hapticTap()
          setOpen((prev) => !prev)
        }}
        aria-label={
          hasAnySaved
            ? `Bookmark chapters (${bookmarkedCount} of ${chapters.length} saved)`
            : 'Bookmark chapters'
        }
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Bookmark className={cn('h-3.5 w-3.5', hasAnySaved && 'fill-current text-primary')} />
        <span className="hidden sm:inline">{desktopLabel}</span>
        <ChevronDown
          className={cn(
            'hidden h-3 w-3 opacity-60 transition-transform sm:inline',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </Button>

      {open && (
        <div
          role="menu"
          aria-label="Bookmark chapters"
          className="absolute right-0 top-full z-50 mt-2 w-52 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Bookmark chapters
          </p>
          {chapters.map((ch) => {
            const saved = isBookmarked(ch.bookId, ch.chapter)
            const refLabel = `${ch.book} ${ch.chapter}`
            return (
              <button
                key={`${ch.bookId}:${ch.chapter}`}
                type="button"
                role="menuitemcheckbox"
                aria-checked={saved}
                onClick={() => {
                  hapticTap()
                  void onToggleChapter(ch)
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                  saved && 'bg-accent/50 font-medium',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Bookmark
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      saved ? 'fill-current text-primary' : 'text-muted-foreground',
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{refLabel}</span>
                </span>
                {saved && (
                  <span className="shrink-0 text-[11px] font-medium text-primary">Saved</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
