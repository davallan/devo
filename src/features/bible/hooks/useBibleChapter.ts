import { type QueryClient, useQuery } from '@tanstack/react-query'
import { type BibleBook, getAdjacentChapter } from '@/features/bible/data/bibleBooks'
import { type BsbPassageResult, fetchBsbPassage } from '@/features/bible/lib/bsbApi'

const CHAPTER_GC_TIME_MS = 1000 * 60 * 60 * 24

export function bibleChapterQueryKey(bookId: string, chapter: number) {
  return ['bsb-chapter', bookId, chapter] as const
}

/** Fetches a single BSB Bible chapter without mutating the active daily-reading cache. */
function fetchBibleChapter(book: BibleBook, chapter: number): Promise<BsbPassageResult> {
  return fetchBsbPassage(`${book.name} ${chapter}`, [
    { book: book.name, bookId: book.bookId, chapter },
  ])
}

/** Queries a full Bible chapter with long-lived caching and minimal refetch churn. */
export function useBibleChapterQuery(book: BibleBook, chapter: number) {
  return useQuery({
    queryKey: bibleChapterQueryKey(book.bookId, chapter),
    queryFn: () => fetchBibleChapter(book, chapter),
    staleTime: Infinity,
    gcTime: CHAPTER_GC_TIME_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}

/** Prefetches previous and next chapters across book boundaries for instant paging. */
export function prefetchAdjacentChapters(
  queryClient: QueryClient,
  bookId: string,
  chapter: number,
): void {
  const adjacent = [
    getAdjacentChapter(bookId, chapter, -1),
    getAdjacentChapter(bookId, chapter, 1),
  ]

  for (const target of adjacent) {
    if (!target) continue
    void queryClient.prefetchQuery({
      queryKey: bibleChapterQueryKey(target.book.bookId, target.chapter),
      queryFn: () => fetchBibleChapter(target.book, target.chapter),
      staleTime: Infinity,
      gcTime: CHAPTER_GC_TIME_MS,
    })
  }
}
