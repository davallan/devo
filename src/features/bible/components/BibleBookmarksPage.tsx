import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowRight, ArrowUpDown, Bookmark, Trash2 } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { bibleChapterQueryKey } from '@/features/bible/hooks/useBibleChapter'
import { useBookmarks } from '@/features/bible/hooks/useBookmarks'
import {
  type BsbPassageResult,
  extractChapterVerseText,
  fetchBsbPassage,
} from '@/features/bible/lib/bsbApi'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

type SortOrder = 'recent' | 'canonical'

export function BibleBookmarksPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { bookmarks, loading, error, removeBookmark } = useBookmarks()
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')

  const sortedBookmarks = useMemo(() => {
    if (sortOrder === 'canonical') {
      return [...bookmarks].sort((a, b) => a.canonicalOrder - b.canonicalOrder)
    }
    return [...bookmarks].sort((a, b) => b.createdAt - a.createdAt)
  }, [bookmarks, sortOrder])

  const distinctVerseChapters = useMemo(() => {
    const seen = new Map<string, { bookId: string; chapter: number }>()
    for (const item of bookmarks) {
      if (item.verse === null) continue
      const key = `${item.bookId}:${item.chapter}`
      if (!seen.has(key)) {
        seen.set(key, { bookId: item.bookId, chapter: item.chapter })
      }
    }
    return Array.from(seen.values())
  }, [bookmarks])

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

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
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
        <LoadingSpinner label="Loading bookmarks…" className="py-12" />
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
        <Card>
          <CardContent className="divide-y p-0">
            {sortedBookmarks.map((bookmark) => {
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
                      void removeBookmark(bookmark.key)
                    }}
                    className="mr-2 h-7 w-7 shrink-0 text-muted-foreground/70 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
