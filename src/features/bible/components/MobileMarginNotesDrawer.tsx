import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import type { ApiDatasetEntityChapterData } from 'free-use-bible-api'
import { Feather, GitBranch } from 'lucide-react'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { ChapterContextPanel } from '@/features/bible/components/ChapterContextPanel'
import { MarginNotesPanel } from '@/features/bible/components/MarginNotesPanel'
import { cn } from '@/lib/utils'

export type StudyPanelTab = 'notes' | 'context'

const STUDY_TAB_OPTIONS: ReadonlyArray<SegmentedControlOption<StudyPanelTab>> = [
  { value: 'notes', label: 'Notes', icon: Feather },
  { value: 'context', label: 'Context', icon: GitBranch },
]

interface MobileMarginNotesDrawerProps {
  open: boolean
  openedBySwipe: boolean
  peekTranslateX: number | null
  isPeeking: boolean
  bookId: string
  chapter: number
  passageKey: string
  passageTitle: string
  noteBody: string
  loading: boolean
  syncError: string | null
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  bibleGraphActive?: boolean
  activeTab?: StudyPanelTab
  onTabChange?: (tab: StudyPanelTab) => void
  chapterGraphData?: ApiDatasetEntityChapterData | null
  loadingChapterGraph?: boolean
  onSelectVerse?: (verse: number) => void
  onClose: () => void
}

function readVisualViewportHeight(): number | null {
  if (typeof window === 'undefined' || !window.visualViewport) return null
  const vv = window.visualViewport
  return vv.height < window.innerHeight - 20 ? vv.height : null
}

/**
 * Full-screen Radix Dialog drawer for Margin Notes on mobile.
 * Adapts height to the virtual keyboard via `visualViewport` and supports
 * live horizontal swipe-right-to-dismiss without a route swap.
 */
export function MobileMarginNotesDrawer({
  open,
  openedBySwipe,
  peekTranslateX,
  isPeeking,
  bookId,
  chapter,
  passageKey,
  passageTitle,
  noteBody,
  loading,
  syncError,
  onSave,
  bibleGraphActive = false,
  activeTab = 'notes',
  onTabChange,
  chapterGraphData = null,
  loadingChapterGraph = false,
  onSelectVerse,
  onClose,
}: MobileMarginNotesDrawerProps) {
  const [keyboardHeight, setKeyboardHeight] = useState<number | null>(readVisualViewportHeight)
  const dragRef = useRef<{ x: number; y: number; time: number; locked: boolean } | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const [dragX, setDragX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [isDismissing, setIsDismissing] = useState(false)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const sync = () => setKeyboardHeight(readVisualViewportHeight())
    vv.addEventListener('resize', sync)
    return () => vv.removeEventListener('resize', sync)
  }, [])

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  const isVisible = open || peekTranslateX !== null

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!open || isDismissing || e.touches.length !== 1) return
    if (window.getSelection()?.toString().trim()) {
      dragRef.current = null
      return
    }
    if (
      e.target instanceof Element &&
      e.target.closest('[data-toolbar-scroll="true"]')
    ) {
      dragRef.current = null
      return
    }
    const t = e.touches[0]
    dragRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: false }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = dragRef.current
    if (!open || isDismissing || !start || e.touches.length !== 1) return
    if (window.getSelection()?.toString().trim()) return

    const t = e.touches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (!start.locked) {
      if (dx > 12 && dx > Math.abs(dy) * 1.4) {
        start.locked = true
        setIsDragging(true)
      } else if (Math.abs(dy) > 12) {
        dragRef.current = null
        return
      } else {
        return
      }
    }
    setDragX(Math.max(0, dx))
  }

  const triggerAnimatedClose = () => {
    if (isDismissing) return
    setIsDismissing(true)
    setDragX(window.innerWidth)
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setIsDismissing(false)
      setDragX(0)
      onClose()
    }, 200)
  }

  const handleTouchEnd = () => {
    const start = dragRef.current
    dragRef.current = null
    setIsDragging(false)
    if (!start || !start.locked) {
      setDragX(0)
      return
    }
    const elapsed = Math.max(1, Date.now() - start.time)
    const velocity = dragX / elapsed
    if (dragX > 90 || (dragX > 36 && velocity > 0.45)) {
      triggerAnimatedClose()
      return
    }
    setDragX(0)
  }

  const activeTranslateX = peekTranslateX !== null ? peekTranslateX : dragX
  const disableTransition = peekTranslateX !== null ? isPeeking : isDragging

  return (
    <DialogPrimitive.Root
      open={isVisible}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          triggerAnimatedClose()
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onMouseDownCapture={(e) => {
            const button = e.target instanceof Element ? e.target.closest('button') : null
            if (button && button.getAttribute('role') !== 'tab') {
              e.preventDefault()
            }
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          style={{
            height:
              keyboardHeight !== null
                ? `${keyboardHeight}px`
                : 'calc(100dvh - env(keyboard-inset-height, 0px))',
            transform: `translateX(${activeTranslateX}px)`,
            transition: disableTransition
              ? 'none'
              : activeTranslateX > 0 || isDismissing || peekTranslateX !== null
                ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
                : undefined,
          }}
          className={cn(
            'fixed inset-x-0 top-0 z-50 flex flex-col overflow-hidden bg-background px-2.5 pt-safe pb-3 shadow-2xl focus:outline-none',
            open && !openedBySwipe && !isDismissing && 'animate-slide-in-right',
          )}
        >
          <DialogPrimitive.Title className="sr-only">
            {bibleGraphActive && activeTab === 'context'
              ? `Chapter Context — ${passageTitle}`
              : `Margin Notes — ${passageTitle}`}
          </DialogPrimitive.Title>
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 pt-3">
            {bibleGraphActive && onTabChange && (
              <SegmentedControl
                size="sm"
                ariaLabel="Study panel view"
                options={STUDY_TAB_OPTIONS}
                value={activeTab}
                onChange={onTabChange}
              />
            )}
            {bibleGraphActive && activeTab === 'context' ? (
              <ChapterContextPanel
                bookId={bookId}
                chapter={chapter}
                passageTitle={passageTitle}
                chapterData={chapterGraphData}
                loading={loadingChapterGraph}
                onSelectVerse={(verse) => {
                  onSelectVerse?.(verse)
                  triggerAnimatedClose()
                }}
                closeOnNavigate
                onClose={triggerAnimatedClose}
                className="mx-0 flex min-h-0 flex-1 flex-col rounded-xl border"
              />
            ) : (
              <MarginNotesPanel
                passageKey={passageKey}
                passageTitle={passageTitle}
                noteBody={noteBody}
                loading={loading}
                syncError={syncError}
                onSave={onSave}
                onClose={triggerAnimatedClose}
                className="mx-0 flex min-h-0 flex-1 flex-col rounded-xl border"
              />
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
