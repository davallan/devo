import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowUpDown, Feather } from 'lucide-react'
import { ListRowsSkeleton } from '@/components/shared/ContentSkeleton'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import {
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { useMarginNotesList } from '@/features/bible/hooks/useMarginNotes'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

type SortOrder = 'recent' | 'canonical'

function MarginNotePreviewBody({ body }: { body: string }) {
  const [previewEl, setPreviewEl] = useState<HTMLDivElement | null>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)

  useEffect(() => {
    if (!previewEl) return
    const measure = () => {
      setIsOverflowing(previewEl.scrollHeight - previewEl.clientHeight > 2)
    }
    const rafId = window.requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(previewEl)
    return () => {
      window.cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [previewEl, body])

  const fadeMask = isOverflowing
    ? 'linear-gradient(to bottom, black calc(100% - 2rem), transparent 100%)'
    : undefined

  return (
    <div
      ref={setPreviewEl}
      style={
        fadeMask
          ? {
              maskImage: fadeMask,
              WebkitMaskImage: fadeMask,
            }
          : undefined
      }
      className="max-h-24 overflow-hidden"
    >
      <MarkdownContent disableLinks>
        {body}
      </MarkdownContent>
    </div>
  )
}

export function BibleMarginNotesPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { biblePosition } = usePreferences()
  const { notes, loading, error } = useMarginNotesList()

  const [searchQuery, setSearchQuery] = useState('')
  const [scope, setScope] = useState<{ testament?: Testament; book?: string }>({})
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')

  const currentBook = getBibleBook(biblePosition.bookId)
  const scopedBook = getBibleBook(scope.book)
  const hasActiveFilters = Boolean(searchQuery.trim() || scope.testament || scopedBook)

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  const filteredNotes = useMemo(() => {
    const trimmed = searchQuery.trim()
    const lower = trimmed.toLowerCase()
    const parsedRef = trimmed ? parseBibleReferenceQuery(trimmed) : null

    const filtered = notes.filter((note) => {
      if (scopedBook && note.book?.bookId !== scopedBook.bookId) {
        return false
      }
      if (!scopedBook && scope.testament && note.book?.testament !== scope.testament) {
        return false
      }
      if (!lower) return true

      if (
        parsedRef &&
        note.book?.bookId === parsedRef.book.bookId &&
        note.chapter === parsedRef.chapter
      ) {
        return true
      }

      return (
        note.title.toLowerCase().includes(lower) ||
        (note.book?.bookId.toLowerCase().includes(lower) ?? false) ||
        note.body.toLowerCase().includes(lower)
      )
    })

    if (sortOrder === 'canonical') {
      return [...filtered].sort((a, b) => a.canonicalOrder - b.canonicalOrder)
    }
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [notes, searchQuery, scopedBook, scope.testament, sortOrder])

  const subtitle =
    notes.length === 0
      ? 'Notes across your Bible reading'
      : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} saved`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Margin Notes"
        subtitle={subtitle}
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : 'Back to books'}
        actions={
          notes.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                setSortOrder((prev) => (prev === 'recent' ? 'canonical' : 'recent'))
              }}
              aria-label={
                sortOrder === 'recent' ? 'Sorted by recent. Switch to Bible order' : 'Sorted by Bible order. Switch to recent'
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortOrder === 'recent' ? 'Recent' : 'Bible order'}</span>
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <ListRowsSkeleton rows={4} label="Loading margin notes…" />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : notes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Feather className="h-6 w-6 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No margin notes yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Open any chapter in the Bible Reader and tap Notes to jot thoughts alongside
                Scripture.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" onClick={() => hapticTap()}>
              <Link to="/bible">Open Bible</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-2.5">
            <SearchInput
              value={searchQuery}
              onValueChange={setSearchQuery}
              placeholder="Search notes or passages…"
              aria-label="Search margin notes or Bible passages"
            />

            <div className="flex items-center justify-between gap-2">
              <SearchScopePicker
                testament={scope.testament}
                scopedBook={scopedBook}
                currentBook={currentBook}
                dialogTitle="Filter Margin Notes"
                dialogDescription="Limit notes to a testament or a single book of the Bible."
                onSelectScope={setScope}
              />

              {hasActiveFilters && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {filteredNotes.length.toLocaleString()}{' '}
                  {filteredNotes.length === 1 ? 'note' : 'notes'}
                </span>
              )}
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2.5 py-10 text-center">
                <p className="text-sm text-muted-foreground">No matching margin notes found.</p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      setSearchQuery('')
                      setScope({})
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">

              <Card>
                <div className="divide-y divide-border">
                  {filteredNotes.map((note) => {
                    const targetSearch =
                      note.book && note.chapter
                        ? { book: note.book.bookId, chapter: note.chapter, notes: true }
                        : { notes: true }

                    return (
                      <Link
                        key={note.passageKey}
                        to="/bible"
                        search={targetSearch}
                        onClick={() => hapticTap()}
                        className="block space-y-1 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40 sm:px-5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="truncate font-serif text-sm font-semibold text-primary">
                            {note.title}
                          </h2>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {formatShortDate(note.updatedAt)}
                          </span>
                        </div>

                        <MarginNotePreviewBody body={note.body} />
                      </Link>
                    )
                  })}
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  )
}
