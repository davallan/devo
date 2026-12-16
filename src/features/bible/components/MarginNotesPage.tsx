import { useEffect, useRef, useState } from 'react'
import { useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { Check, Loader2 } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/contexts/preferences-context'
import { BIBLE_BOOKS, clampChapter, getBibleBook } from '@/features/bible/data/bibleBooks'
import { useMarginNotes } from '@/features/bible/hooks/useMarginNotes'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface MarginNotesFormContentProps {
  passageKey: string
  passageTitle: string
  remoteBody: string
  syncError: string | null
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onBack: () => void
}

function MarginNotesFormContent({
  passageKey,
  passageTitle,
  remoteBody,
  syncError,
  onSave,
  onBack,
}: MarginNotesFormContentProps) {
  const [draft, setDraft] = useState(remoteBody)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const draftRef = useRef(draft)
  const dirtyRef = useRef(false)
  const lastSavedRef = useRef(remoteBody)
  const debounceRef = useRef<number | null>(null)
  const onSaveRef = useRef(onSave)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  useEffect(() => {
    if (remoteBody === lastSavedRef.current) return
    lastSavedRef.current = remoteBody
    if (dirtyRef.current) return
    draftRef.current = remoteBody
    const id = window.requestAnimationFrame(() => {
      setDraft(remoteBody)
    })
    return () => window.cancelAnimationFrame(id)
  }, [remoteBody])

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      if (dirtyRef.current) {
        dirtyRef.current = false
        void onSaveRef.current(passageKey, draftRef.current)
      }
    }
  }, [passageKey])

  const persistDraft = async (nextBody: string) => {
    setSaveState('saving')
    try {
      await onSaveRef.current(passageKey, nextBody)
      lastSavedRef.current = nextBody.trim()
      dirtyRef.current = false
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }

  const handleChange = (nextBody: string) => {
    draftRef.current = nextBody
    dirtyRef.current = true
    setDraft(nextBody)
    setSaveState('saving')

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null
      void persistDraft(nextBody)
    }, 600)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    await persistDraft(draftRef.current)
    hapticSuccess()
    onBack()
  }

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    const touch = e.touches[0]
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || e.changedTouches.length !== 1) return

    if (window.getSelection()?.toString().trim()) return

    const touch = e.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (dx > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      hapticTap()
      onBack()
    }
  }

  return (
    <div
      className="h-full"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <AdaptiveForm
        title="Margin Notes"
        subtitle={passageTitle}
        onBack={onBack}
        backLabel="Back to passage"
        onSubmit={handleSubmit}
        containerClassName="animate-slide-in-right"
        className="space-y-3"
      >
      {({ isMobileLayout }) => (
        <>
          <MarkdownEditor
            value={draft}
            onChange={handleChange}
            autoFocus
            fillHeight={isMobileLayout}
            persistentToolbar
            placeholder={`Write margin notes for ${passageTitle}…`}
            className={
              isMobileLayout
                ? '-mx-3 rounded-none border-x-0 bg-card'
                : '-mx-4 -mt-4 min-h-[280px] rounded-b-none rounded-t-xl border-0 border-b bg-transparent focus-within:ring-0 sm:-mx-5 sm:-mt-5'
            }
          />

          {(saveState === 'error' || syncError) && (
            <p role="alert" className="text-xs text-destructive">
              {syncError ?? 'Could not save margin note. Please try again.'}
            </p>
          )}

          <div
            className={cn(
              'flex items-center justify-between gap-2',
              isMobileLayout && 'shrink-0',
            )}
          >
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              {saveState === 'saving' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving…
                </>
              ) : saveState === 'saved' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-primary" />
                  Saved
                </>
              ) : null}
            </span>

            <Button type="submit" size="sm" onClick={() => hapticTap()}>
              <Check className="h-3.5 w-3.5" />
              Done
            </Button>
          </div>
        </>
      )}
      </AdaptiveForm>
    </div>
  )
}

export function MarginNotesPage() {
  const search = useSearch({ from: '/bible/notes' })
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const { biblePosition } = usePreferences()

  const searchBook = getBibleBook(search.book)
  const book = searchBook ?? getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const chapter = clampChapter(book, searchBook ? search.chapter : biblePosition.chapter)
  const passageKey = `${book.bookId}:${chapter}`
  const passageTitle = `${book.name} ${chapter}`

  const { noteBody, loading, syncError, saveMarginNote } = useMarginNotes(passageKey)

  const goBack = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({
        to: '/bible',
        search: { book: book.bookId, chapter },
      })
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Margin Notes"
          subtitle={passageTitle}
          onBack={goBack}
          backLabel="Back to passage"
        />
        <LoadingSpinner />
      </div>
    )
  }

  return (
    <MarginNotesFormContent
      key={passageKey}
      passageKey={passageKey}
      passageTitle={passageTitle}
      remoteBody={noteBody}
      syncError={syncError}
      onSave={saveMarginNote}
      onBack={goBack}
    />
  )
}
