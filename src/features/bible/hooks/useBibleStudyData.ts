import { useQuery } from '@tanstack/react-query'
import {
  fetchChapterCrossReferences,
  fetchChapterStudyEntities,
} from '@/features/bible/lib/bsbApi'

const STUDY_GC_TIME_MS = 1000 * 60 * 60 * 24

/** Lazily queries OpenBible cross-references for a chapter when the Study tab is active. */
export function useChapterCrossReferencesQuery(
  bookId: string,
  chapter: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['helloao-cross-ref', bookId, chapter] as const,
    queryFn: () => fetchChapterCrossReferences(bookId, chapter),
    enabled,
    staleTime: Infinity,
    gcTime: STUDY_GC_TIME_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}

/** Lazily queries HelloAO `history-globe` + `theographic` places, people, and events when Study is active. */
export function useChapterStudyEntitiesQuery(
  bookId: string,
  chapter: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['helloao-study-entities', bookId, chapter] as const,
    queryFn: () => fetchChapterStudyEntities(bookId, chapter),
    enabled,
    staleTime: Infinity,
    gcTime: STUDY_GC_TIME_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}
