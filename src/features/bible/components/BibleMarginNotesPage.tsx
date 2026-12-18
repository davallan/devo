import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowUpDown, Feather, Search, X } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { parseBibleReferenceQuery, type Testament } from '@/features/bible/data/bibleBooks'
import { useMarginNotesList } from '@/features/bible/hooks/useMarginNotes'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

type TestamentFilter = 'ALL' | Testament
type SortOrder = 'recent' | 'canonical'

const TESTAMENT_FILTER_OPTIONS: ReadonlyArray<{ value: TestamentFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'OT', label: 'Old Testament' },
  { value: 'NT', label: 'New Testament' },
]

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
      <MarkdownContent disableLinks className="font-reading text-sm leading-relaxed text-foreground/90">
        {body}
      </MarkdownContent>
    </div>
  )
}

export function BibleMarginNotesPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { notes, loading, error } = useMarginNotesList()

  const [searchQuery, setSearchQuery] = useState('')
  const [testamentFilter, setTestamentFilter] = useState<TestamentFilter>('ALL')
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')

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
      if (testamentFilter !== 'ALL' && note.book?.testament !== testamentFilter) {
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
  }, [notes, searchQuery, testamentFilter, sortOrder])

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
        <LoadingSpinner label="Loading margin notes…" className="py-12" />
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
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes or passages…"
                aria-label="Search margin notes or Bible passages"
                className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    hapticTap()
                    setSearchQuery('')
                  }}
                  className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <SegmentedControl
              ariaLabel="Testament filter"
              options={TESTAMENT_FILTER_OPTIONS}
              value={testamentFilter}
              onChange={setTestamentFilter}
            />
          </div>

          {filteredNotes.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="text-sm text-muted-foreground">No matching margin notes found.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {(searchQuery.trim() || testamentFilter !== 'ALL') && (
                <div className="px-0.5 text-xs text-muted-foreground tabular-nums">
                  {filteredNotes.length.toLocaleString()}{' '}
                  {filteredNotes.length === 1 ? 'note' : 'notes'}
                </div>
              )}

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
