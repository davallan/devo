import { useMemo, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowRight, ArrowUpDown, Bookmark, Trash2 } from 'lucide-react'
import { ListRowsSkeleton } from '@/components/shared/ContentSkeleton'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import { OfflineBibleNudgeBanner } from '@/features/bible/components/OfflineBibleNudgeBanner'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import {
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { bibleChapterQueryKey } from '@/features/bible/hooks/useBibleChapter'
import { useBookmarks } from '@/features/bible/hooks/useBookmarks'
import type { BookmarkEntry } from '@/features/bible/lib/bookmarks'
import {
  type BsbPassageResult,
  extractChapterVerseText,
  fetchBsbPassage,
} from '@/features/bible/lib/bsbApi'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

type SortOrder = 'recent' | 'canonical'

const PAGE_SIZE = 30

export function BibleBookmarksPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const queryClient = useQueryClient()
  const { biblePosition } = usePreferences()
  const { showToast } = useToast()
  const { bookmarks, loading, error, addBookmark, removeBookmark } = useBookmarks()
  const [searchQuery, setSearchQuery] = useState('')
  const [scope, setScope] = useState<{ testament?: Testament; book?: string }>({})
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const currentBook = getBibleBook(biblePosition.bookId)
  const scopedBook = getBibleBook(scope.book)
  const hasActiveFilters = Boolean(searchQuery.trim() || scope.testament || scopedBook)

  const filterKey = `${searchQuery.trim()}|${scope.testament ?? ''}|${scopedBook?.bookId ?? ''}|${sortOrder}`
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey)
    setLimit(PAGE_SIZE)
  }

  const filteredBookmarks = useMemo(() => {
    const trimmed = searchQuery.trim()
    const lower = trimmed.toLowerCase()
    const parsedRef = trimmed ? parseBibleReferenceQuery(trimmed) : null

    const filtered = bookmarks.filter((bookmark) => {
      if (scopedBook && bookmark.bookId !== scopedBook.bookId) {
        return false
      }
      if (!scopedBook && scope.testament && bookmark.book.testament !== scope.testament) {
        return false
      }
      if (!lower) return true

      if (
        parsedRef &&
        bookmark.bookId === parsedRef.book.bookId &&
        bookmark.chapter === parsedRef.chapter &&
        (parsedRef.verse === undefined || bookmark.verse === parsedRef.verse)
      ) {
        return true
      }

      if (
        bookmark.reference.toLowerCase().includes(lower) ||
        bookmark.bookId.toLowerCase().includes(lower)
      ) {
        return true
      }

      if (bookmark.verse !== null) {
        const cached = queryClient.getQueryData<BsbPassageResult>(
          bibleChapterQueryKey(bookmark.bookId, bookmark.chapter),
        )
        const chapterData = cached?.chapters[0]
        if (chapterData) {
          const preview = extractChapterVerseText(chapterData, bookmark.verse)
          if (preview.toLowerCase().includes(lower)) return true
        }
      }

      return false
    })

    if (sortOrder === 'canonical') {
      return [...filtered].sort((a, b) => a.canonicalOrder - b.canonicalOrder)
    }
    return [...filtered].sort((a, b) => b.createdAt - a.createdAt)
  }, [bookmarks, searchQuery, scopedBook, scope.testament, sortOrder, queryClient])

  const visibleBookmarks = useMemo(
    () => filteredBookmarks.slice(0, limit),
    [filteredBookmarks, limit],
  )
  const hasMore = filteredBookmarks.length > visibleBookmarks.length

  // Load distinct Bible chapters only for currently visible verse bookmarks (offline-first).
  const distinctVerseChapters = useMemo(() => {
    const seen = new Map<string, { bookId: string; chapter: number }>()
    for (const item of visibleBookmarks) {
      if (item.verse === null) continue
      const key = `${item.bookId}:${item.chapter}`
      if (!seen.has(key)) {
        seen.set(key, { bookId: item.bookId, chapter: item.chapter })
      }
    }
    return Array.from(seen.values())
  }, [visibleBookmarks])

  const chapterQueries = useQueries({
    queries: distinctVerseChapters.map(({ bookId, chapter }) => {
      const book = getBibleBook(bookId)
      return {
        queryKey: bibleChapterQueryKey(bookId, chapter),
        queryFn: () => {
          if (!book) throw new Error(`Unknown book ${bookId}`)
          return fetchBsbPassage(`${book.name} ${chapter}`, [
            { book: book.name, bookId: book.bookId, chapter },
          ])
        },
        enabled: Boolean(book),
        staleTime: Infinity,
        gcTime: 1000 * 60 * 60 * 24,
        refetchOnWindowFocus: false,
      }
    }),
  })

  const chapterDataByKey = useMemo(() => {
    const map = new Map<string, BsbPassageResult>()
    distinctVerseChapters.forEach(({ bookId, chapter }, idx) => {
      const data = chapterQueries[idx]?.data
      if (data) {
        map.set(`${bookId}:${chapter}`, data)
      }
    })
    return map
  }, [distinctVerseChapters, chapterQueries])

  const groupedByBook = useMemo(() => {
    if (sortOrder !== 'canonical') return null
    const groups: Array<{ bookId: string; bookName: string; items: BookmarkEntry[] }> = []
    for (const bookmark of visibleBookmarks) {
      const prev = groups[groups.length - 1]
      if (prev && prev.bookId === bookmark.bookId) {
        prev.items.push(bookmark)
      } else {
        groups.push({
          bookId: bookmark.bookId,
          bookName: bookmark.book.name,
          items: [bookmark],
        })
      }
    }
    return groups
  }, [visibleBookmarks, sortOrder])

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  const handleDeleteBookmark = async (bookmark: BookmarkEntry) => {
    await removeBookmark(bookmark.key)
    showToast({
      message: `Removed bookmark ${bookmark.reference}`,
      action: {
        label: 'Undo',
        onClick: async () => {
          await addBookmark(bookmark.bookId, bookmark.chapter, bookmark.verse)
        },
      },
    })
  }

  const renderBookmarkRow = (bookmark: BookmarkEntry) => {
    const chapterData =
      bookmark.verse !== null
        ? chapterDataByKey.get(`${bookmark.bookId}:${bookmark.chapter}`)?.chapters[0]
        : undefined
    const versePreview =
      chapterData && bookmark.verse !== null
        ? extractChapterVerseText(chapterData, bookmark.verse)
        : null

    return (
      <div
        key={bookmark.key}
        className="flex items-center gap-2 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/50"
      >
        <Link
          to="/bible"
          search={{
            book: bookmark.bookId,
            chapter: bookmark.chapter,
            ...(bookmark.verse !== null ? { verse: bookmark.verse } : {}),
          }}
          onClick={() => hapticTap()}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 pl-4 pr-1 sm:pl-5"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2">
              <Bookmark
                className="h-3.5 w-3.5 shrink-0 fill-current text-primary"
                aria-hidden="true"
              />
              <span className="truncate font-serif text-sm font-semibold text-foreground">
                {bookmark.reference}
              </span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {formatShortDate(bookmark.createdAt)}
              </span>
            </div>
            {versePreview && (
              <p className="truncate pl-5.5 font-reading text-xs text-muted-foreground">
                {versePreview}
              </p>
            )}
          </div>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Link>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove bookmark for ${bookmark.reference}`}
          title="Remove bookmark"
          onClick={() => {
            hapticTap()
            void handleDeleteBookmark(bookmark)
          }}
          className="mr-2 h-9 w-9 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:h-8 sm:w-8"
        >
          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        </Button>
      </div>
    )
  }

  const subtitle =
    bookmarks.length === 0
      ? 'Saved Scripture passages'
      : `${bookmarks.length} ${bookmarks.length === 1 ? 'bookmark' : 'bookmarks'} saved`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bookmarks"
        subtitle={subtitle}
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : 'Back to books'}
        actions={
          bookmarks.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                setSortOrder((prev) => (prev === 'recent' ? 'canonical' : 'recent'))
              }}
              aria-label={
                sortOrder === 'recent'
                  ? 'Sorted by recent. Switch to Bible order'
                  : 'Sorted by Bible order. Switch to recent'
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortOrder === 'recent' ? 'Recent' : 'Bible order'}</span>
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <ListRowsSkeleton rows={5} showBody={false} label="Loading bookmarks…" />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : bookmarks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Bookmark className="h-6 w-6 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No bookmarks yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Select any verse or tap the bookmark button in a Scripture passage to save it here.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" onClick={() => hapticTap()}>
              <Link to="/bible">Open Bible</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <OfflineBibleNudgeBanner
            itemCount={bookmarks.length}
            benefitLabel="instant bookmark previews"
          />

          <div className="space-y-2.5">
            <SearchInput
              value={searchQuery}
              onValueChange={setSearchQuery}
              placeholder="Search bookmarks or passages…"
              aria-label="Search bookmarked Bible passages"
            />

            <div className="flex items-center justify-between gap-2">
              <SearchScopePicker
                testament={scope.testament}
                scopedBook={scopedBook}
                currentBook={currentBook}
                dialogTitle="Filter Bookmarks"
                dialogDescription="Limit bookmarks to a testament or a single book of the Bible."
                onSelectScope={setScope}
              />

              {hasActiveFilters && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {filteredBookmarks.length.toLocaleString()}{' '}
                  {filteredBookmarks.length === 1 ? 'bookmark' : 'bookmarks'}
                </span>
              )}
            </div>
          </div>

          {filteredBookmarks.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2.5 py-10 text-center">
                <p className="text-sm text-muted-foreground">No matching bookmarks found.</p>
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
            <div className="space-y-4">

              {groupedByBook ? (
                <div className="space-y-4">
                  {groupedByBook.map((group) => (
                    <section key={group.bookId} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 px-0.5">
                        <h2 className="font-serif text-sm font-semibold text-foreground">
                          {group.bookName}
                        </h2>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {group.items.length}
                        </span>
                      </div>
                      <Card>
                        <CardContent className="divide-y p-0">
                          {group.items.map(renderBookmarkRow)}
                        </CardContent>
                      </Card>
                    </section>
                  ))}
                </div>
              ) : (
                <Card>
                  <CardContent className="divide-y p-0">
                    {visibleBookmarks.map(renderBookmarkRow)}
                  </CardContent>
                </Card>
              )}

              {hasMore && (
                <div className="flex flex-col items-center gap-1.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      setLimit((prev) => prev + PAGE_SIZE)
                    }}
                  >
                    Show more bookmarks
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Showing {visibleBookmarks.length.toLocaleString()} of{' '}
                    {filteredBookmarks.length.toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
