import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Highlighter,
  Pencil,
  Plus,
  Search,
  Tag,
  Tags,
  X,
} from 'lucide-react'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/contexts/toast-context'
import { HighlightTagDialog } from '@/features/bible/components/HighlightTagDialog'
import { OfflineBibleNudgeBanner } from '@/features/bible/components/OfflineBibleNudgeBanner'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { bibleChapterQueryKey } from '@/features/bible/hooks/useBibleChapter'
import { useHighlights } from '@/features/bible/hooks/useHighlights'
import {
  type BsbPassageResult,
  extractChapterVerseText,
  fetchBsbPassage,
} from '@/features/bible/lib/bsbApi'
import {
  groupBibleHighlights,
  type GroupedBibleHighlight,
  type HighlightTag,
  normalizeTagIds,
} from '@/features/bible/lib/highlights'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const UNTAGGED_FILTER_ID = '__untagged__'
type SortOrder = 'recent' | 'canonical'

const PAGE_SIZE = 30

export function BibleHighlightsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { showToast } = useToast()

  const {
    tags,
    tagMap,
    bibleHighlights,
    loading,
    error,
    highlightVerses,
    setVersesTags,
    removeBibleHighlights,
    createTag,
    renameTag,
    deleteTag,
  } = useHighlights()

  const [selectedFilters, setSelectedFilters] = useState<string[]>([])
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false)
  const [filterSearchQuery, setFilterSearchQuery] = useState('')
  const filterDropdownRef = useRef<HTMLDivElement | null>(null)
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [manageTagsOpen, setManageTagsOpen] = useState(false)
  const [editingTag, setEditingTag] = useState<HighlightTag | null>(null)
  const [tagEditorOpen, setTagEditorOpen] = useState(false)
  const [editingHighlightKeys, setEditingHighlightKeys] = useState<{
    reference: string
    keys: string[]
  } | null>(null)
  const [pendingAttachTarget, setPendingAttachTarget] = useState<{
    reference: string
    keys: string[]
    currentTagIds: string[]
  } | null>(null)

  const validTagIds = useMemo(() => new Set(tags.map((t) => t.id)), [tags])
  const effectiveFilters = useMemo(
    () =>
      selectedFilters.filter((id) => id === UNTAGGED_FILTER_ID || validTagIds.has(id)),
    [selectedFilters, validTagIds],
  )
  const effectiveFilterSet = useMemo(() => new Set(effectiveFilters), [effectiveFilters])

  const filterKey = `${effectiveFilters.join(',')}|${sortOrder}`
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey)
    setLimit(PAGE_SIZE)
  }

  useEffect(() => {
    if (!filterDropdownOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (
        filterDropdownRef.current &&
        e.target instanceof Node &&
        !filterDropdownRef.current.contains(e.target)
      ) {
        setFilterDropdownOpen(false)
        setFilterSearchQuery('')
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFilterDropdownOpen(false)
        setFilterSearchQuery('')
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [filterDropdownOpen])

  const toggleFilterOption = (filterId: string) => {
    hapticTap()
    setSelectedFilters((prev) =>
      prev.includes(filterId) ? prev.filter((id) => id !== filterId) : [...prev, filterId],
    )
  }

  const clearAllFilters = () => {
    hapticTap()
    setSelectedFilters([])
  }

  const groupedHighlights = useMemo(
    () => groupBibleHighlights(bibleHighlights, validTagIds),
    [bibleHighlights, validTagIds],
  )

  const totalCount = groupedHighlights.length

  const { untaggedCount, tagCounts } = useMemo(() => {
    let untagged = 0
    const counts = new Map<string, number>()
    for (const item of groupedHighlights) {
      if (item.tagIds.length === 0) {
        untagged += 1
      } else {
        for (const tagId of item.tagIds) {
          counts.set(tagId, (counts.get(tagId) ?? 0) + 1)
        }
      }
    }
    return { untaggedCount: untagged, tagCounts: counts }
  }, [groupedHighlights])

  const filteredItems = useMemo(() => {
    const filtered = groupedHighlights.filter((item) => {
      if (effectiveFilterSet.size === 0) return true
      if (effectiveFilterSet.has(UNTAGGED_FILTER_ID) && item.tagIds.length === 0) {
        return true
      }
      return item.tagIds.some((id) => effectiveFilterSet.has(id))
    })

    if (sortOrder === 'canonical') {
      return [...filtered].sort((a, b) => a.canonicalOrder - b.canonicalOrder)
    }
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [groupedHighlights, effectiveFilterSet, sortOrder])

  const normalizedFilterSearch = filterSearchQuery.trim().toLowerCase()
  const dropdownTags = useMemo(() => {
    if (!normalizedFilterSearch) return tags
    return tags.filter((tag) => tag.name.toLowerCase().includes(normalizedFilterSearch))
  }, [tags, normalizedFilterSearch])
  const showUntaggedInDropdown =
    untaggedCount > 0 &&
    (!normalizedFilterSearch || 'untagged'.includes(normalizedFilterSearch))

  const visibleItems = useMemo(() => filteredItems.slice(0, limit), [filteredItems, limit])
  const hasMore = filteredItems.length > visibleItems.length

  // Load distinct Bible chapters only for currently visible highlights (offline-first).
  const distinctChapters = useMemo(() => {
    const seen = new Map<string, { bookId: string; chapter: number }>()
    for (const item of visibleItems) {
      const key = `${item.bookId}:${item.chapter}`
      if (!seen.has(key)) {
        seen.set(key, { bookId: item.bookId, chapter: item.chapter })
      }
    }
    return Array.from(seen.values())
  }, [visibleItems])

  const chapterQueries = useQueries({
    queries: distinctChapters.map(({ bookId, chapter }) => {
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
    distinctChapters.forEach(({ bookId, chapter }, idx) => {
      const data = chapterQueries[idx]?.data
      if (data) {
        map.set(`${bookId}:${chapter}`, data)
      }
    })
    return map
  }, [distinctChapters, chapterQueries])

  const editingHighlightCurrentTagIds = useMemo(() => {
    if (!editingHighlightKeys) return []
    const firstKey = editingHighlightKeys.keys[0]
    const raw = firstKey ? (bibleHighlights[firstKey]?.tagIds ?? []) : []
    return normalizeTagIds(raw, validTagIds)
  }, [editingHighlightKeys, bibleHighlights, validTagIds])

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  const openNewTag = (
    attachTo?: { reference: string; keys: string[]; currentTagIds: string[] } | null,
  ) => {
    setEditingTag(null)
    setPendingAttachTarget(attachTo ?? null)
    setTagEditorOpen(true)
  }

  const openEditTag = (tag: HighlightTag) => {
    setEditingTag(tag)
    setPendingAttachTarget(null)
    setTagEditorOpen(true)
  }

  const handleSaveTag = async (name: string) => {
    if (editingTag) {
      await renameTag(editingTag.id, name)
      showToast({ message: `Renamed tag to “${name}”` })
    } else {
      const created = await createTag(name)
      if (pendingAttachTarget) {
        const nextTags = normalizeTagIds([...pendingAttachTarget.currentTagIds, created.id])
        await setVersesTags(pendingAttachTarget.keys, nextTags)
        showToast({ message: `Tagged ${pendingAttachTarget.reference} with ${created.name}` })
        setPendingAttachTarget(null)
      } else {
        showToast({ message: `Created tag “${created.name}”` })
      }
    }
  }

  const handleToggleHighlightTag = async (tagId: string) => {
    if (!editingHighlightKeys) return
    const hasTag = editingHighlightCurrentTagIds.includes(tagId)
    const nextTags = hasTag
      ? editingHighlightCurrentTagIds.filter((id) => id !== tagId)
      : normalizeTagIds([...editingHighlightCurrentTagIds, tagId])
    await setVersesTags(editingHighlightKeys.keys, nextTags)
  }

  const handleDeleteHighlight = async (hl: GroupedBibleHighlight) => {
    const savedTimestamps = new Map<string, number>()
    for (const key of hl.keys) {
      const existing = bibleHighlights[key]
      if (existing) {
        savedTimestamps.set(key, existing.updatedAt)
      }
    }
    await removeBibleHighlights(hl.keys)
    showToast({
      message: `Removed highlight ${hl.reference}`,
      action: {
        label: 'Undo',
        onClick: async () => {
          await highlightVerses(hl.keys, {
            tagIds: hl.tagIds,
            timestampsMs: savedTimestamps,
          })
        },
      },
    })
  }

  const subtitle =
    totalCount === 0
      ? 'Highlighted Scripture passages'
      : `${totalCount} ${totalCount === 1 ? 'highlight' : 'highlights'} saved`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Highlights"
        subtitle={subtitle}
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : 'Back to books'}
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                setManageTagsOpen(true)
              }}
              aria-label="Manage tags"
            >
              <Tags className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tags</span>
            </Button>
            {totalCount > 1 && (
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
                <span className="hidden sm:inline">
                  {sortOrder === 'recent' ? 'Recent' : 'Bible order'}
                </span>
              </Button>
            )}
          </div>
        }
      />

      {loading ? (
        <LoadingSpinner label="Loading highlights…" className="py-12" />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : totalCount === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Highlighter className="h-6 w-6 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No highlights yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Tap any verse in Scripture to highlight it and organize it with tags.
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
            itemCount={totalCount}
            benefitLabel="instant highlight previews"
          />

          {tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div ref={filterDropdownRef} className="relative">
                <div
                  className={cn(
                    'inline-flex h-9 items-center rounded-lg border text-xs font-medium transition-colors',
                    effectiveFilters.length > 0
                      ? 'border-primary/50 bg-primary/10 text-foreground'
                      : 'border-border/80 bg-card text-foreground hover:bg-accent/50',
                  )}
                >
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={filterDropdownOpen}
                    onClick={() => {
                      hapticTap()
                      setFilterDropdownOpen((prev) => {
                        if (prev) setFilterSearchQuery('')
                        return !prev
                      })
                    }}
                    className="inline-flex h-full cursor-pointer items-center gap-1.5 px-3"
                  >
                    <Tag
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        effectiveFilters.length > 0 ? 'text-primary' : 'text-muted-foreground',
                      )}
                      aria-hidden="true"
                    />
                    <span className="max-w-[11rem] truncate">
                      {effectiveFilters.length === 0
                        ? 'All tags'
                        : effectiveFilters.length === 1
                          ? effectiveFilters[0] === UNTAGGED_FILTER_ID
                            ? 'Untagged'
                            : (tagMap.get(effectiveFilters[0])?.name ?? '1 tag')
                          : `${effectiveFilters.length} tags`}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                        filterDropdownOpen && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>

                  {effectiveFilters.length > 0 && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      aria-label="Clear tag filter"
                      title="Clear tag filter"
                      className="inline-flex h-full cursor-pointer items-center border-l border-primary/25 px-2 text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {filterDropdownOpen && (
                  <div
                    role="dialog"
                    aria-label="Filter highlights by tag"
                    className="absolute left-0 top-full z-30 mt-1.5 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-border/80 bg-popover p-2 text-popover-foreground shadow-lg backdrop-blur-md"
                  >
                    {tags.length > 6 && (
                      <div className="relative mb-2">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          type="search"
                          inputMode="search"
                          enterKeyHint="search"
                          value={filterSearchQuery}
                          onChange={(e) => setFilterSearchQuery(e.target.value)}
                          placeholder="Filter tags…"
                          aria-label="Filter tags"
                          autoComplete="off"
                          data-1p-ignore="true"
                          data-lpignore="true"
                          data-bwignore="true"
                          data-form-type="other"
                          className="h-8 pl-8 pr-7 text-xs [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                        />
                        {filterSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setFilterSearchQuery('')}
                            aria-label="Clear search"
                            className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}

                    <div
                      role="listbox"
                      aria-multiselectable="true"
                      aria-label="Tags"
                      className="max-h-64 space-y-0.5 overflow-y-auto overscroll-contain pr-0.5"
                    >
                      {showUntaggedInDropdown && (
                        <>
                          <button
                            type="button"
                            role="option"
                            aria-selected={effectiveFilterSet.has(UNTAGGED_FILTER_ID)}
                            onClick={() => toggleFilterOption(UNTAGGED_FILTER_ID)}
                            className={cn(
                              'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                              effectiveFilterSet.has(UNTAGGED_FILTER_ID)
                                ? 'bg-primary/12 font-medium text-foreground'
                                : 'text-foreground hover:bg-accent/60',
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                                effectiveFilterSet.has(UNTAGGED_FILTER_ID)
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border bg-background',
                              )}
                            >
                              {effectiveFilterSet.has(UNTAGGED_FILTER_ID) && (
                                <Check className="h-3 w-3" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 truncate">Untagged</span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              {untaggedCount}
                            </span>
                          </button>
                          {dropdownTags.length > 0 && (
                            <div className="my-1 border-t border-border/60" />
                          )}
                        </>
                      )}

                      {dropdownTags.map((tag) => {
                        const isSelected = effectiveFilterSet.has(tag.id)
                        const count = tagCounts.get(tag.id) ?? 0
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => toggleFilterOption(tag.id)}
                            className={cn(
                              'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                              isSelected
                                ? 'bg-primary/12 font-medium text-foreground'
                                : 'text-foreground hover:bg-accent/60',
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                                isSelected
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border bg-background',
                              )}
                            >
                              {isSelected && <Check className="h-3 w-3" />}
                            </span>
                            <Tag className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              {count}
                            </span>
                          </button>
                        )
                      })}

                      {!showUntaggedInDropdown && dropdownTags.length === 0 && (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          No matching tags.
                        </p>
                      )}
                    </div>

                    {effectiveFilters.length > 0 && (
                      <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2">
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="cursor-pointer rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                          Clear all
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap()
                            setFilterDropdownOpen(false)
                            setFilterSearchQuery('')
                          }}
                          className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {effectiveFilters.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {effectiveFilters.map((filterId) => {
                    const label =
                      filterId === UNTAGGED_FILTER_ID
                        ? 'Untagged'
                        : (tagMap.get(filterId)?.name ?? '')
                    if (!label) return null
                    return (
                      <button
                        key={filterId}
                        type="button"
                        onClick={() => toggleFilterOption(filterId)}
                        aria-label={`Remove ${label} filter`}
                        className="inline-flex h-7 max-w-[10rem] cursor-pointer items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-primary/15"
                      >
                        <span className="truncate">{label}</span>
                        <X className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    )
                  })}
                </div>
              )}

              {effectiveFilters.length > 0 && (
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {filteredItems.length} of {totalCount}
                </span>
              )}
            </div>
          )}

          {filteredItems.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2.5 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  {effectiveFilters.length > 1
                    ? 'No highlights match the selected tags.'
                    : 'No highlights match this tag yet.'}
                </p>
                {effectiveFilters.length > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={clearAllFilters}>
                    Clear filter
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              <Card>
                <div className="divide-y divide-border">
                  {visibleItems.map((hl) => {
                    const appliedTags = hl.tagIds
                      .map((id) => tagMap.get(id))
                      .filter((t): t is HighlightTag => Boolean(t))
                    const passage = chapterDataByKey.get(`${hl.bookId}:${hl.chapter}`)
                    const chapter = passage?.chapters[0]
                    const text = chapter
                      ? extractChapterVerseText(chapter, hl.startVerse, hl.endVerse)
                      : null

                    return (
                      <div
                        key={hl.id}
                        className="group relative flex items-start gap-2 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5 py-3.5 pl-4 pr-2 sm:pl-5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to="/bible"
                              search={{
                                book: hl.bookId,
                                chapter: hl.chapter,
                                verse: hl.startVerse,
                                endVerse: hl.endVerse > hl.startVerse ? hl.endVerse : undefined,
                              }}
                              onClick={() => hapticTap()}
                              className="font-serif text-sm font-semibold text-primary hover:underline"
                            >
                              {hl.reference}
                            </Link>

                            <span className="ml-auto text-xs text-muted-foreground">
                              {formatShortDate(hl.updatedAt)}
                            </span>
                          </div>

                          <Link
                            to="/bible"
                            search={{
                              book: hl.bookId,
                              chapter: hl.chapter,
                              verse: hl.startVerse,
                              endVerse: hl.endVerse > hl.startVerse ? hl.endVerse : undefined,
                            }}
                            onClick={() => hapticTap()}
                            className="block"
                          >
                            <p className="line-clamp-3 font-reading text-sm leading-relaxed text-foreground/90">
                              {text ? (
                                <span className="bible-passage">
                                  <span data-highlight="true">{text}</span>
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">Loading text…</span>
                              )}
                            </p>
                          </Link>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {appliedTags.map((tag) => (
                              <button
                                key={tag.id}
                                type="button"
                                onClick={() => {
                                  hapticTap()
                                  setEditingHighlightKeys({
                                    reference: hl.reference,
                                    keys: hl.keys,
                                  })
                                }}
                                aria-label={`Edit tags for ${hl.reference}`}
                                className="inline-flex h-5 max-w-[10rem] cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-muted/60 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground"
                              >
                                <Tag className="h-2.5 w-2.5 shrink-0 opacity-75" aria-hidden="true" />
                                <span className="truncate">{tag.name}</span>
                              </button>
                            ))}

                            <button
                              type="button"
                              onClick={() => {
                                hapticTap()
                                setEditingHighlightKeys({
                                  reference: hl.reference,
                                  keys: hl.keys,
                                })
                              }}
                              aria-label={
                                appliedTags.length > 0
                                  ? `Edit tags for ${hl.reference}`
                                  : `Add tags to ${hl.reference}`
                              }
                              className="inline-flex h-5 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border/80 px-2 text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                            >
                              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>{appliedTags.length > 0 ? 'Tags' : 'Add tag'}</span>
                            </button>
                          </div>
                        </div>

                        <HoldToDeleteButton
                          iconOnly
                          durationMs={1500}
                          ariaLabel={`Hold to remove highlight for ${hl.reference}`}
                          title="Hold to remove highlight"
                          onConfirm={() => handleDeleteHighlight(hl)}
                          className="mr-2 mt-2.5 shrink-0"
                        />
                      </div>
                    )
                  })}
                </div>
              </Card>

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
                    Show more highlights
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Showing {visibleItems.length.toLocaleString()} of{' '}
                    {filteredItems.length.toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <Dialog
        open={Boolean(editingHighlightKeys)}
        onOpenChange={(open) => !open && setEditingHighlightKeys(null)}
      >
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="font-serif">Edit Tags</DialogTitle>
            {editingHighlightKeys && (
              <DialogDescription>{editingHighlightKeys.reference}</DialogDescription>
            )}
          </DialogHeader>

          {editingHighlightKeys && (
            <div className="space-y-1.5">
              {tags.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  No tags yet. Create your first tag below.
                </p>
              ) : (
                tags.map((tag) => {
                  const isSelected = editingHighlightCurrentTagIds.includes(tag.id)
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        hapticTap()
                        void handleToggleHighlightTag(tag.id)
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                        isSelected
                          ? 'border-primary/40 bg-primary/10 font-medium text-foreground'
                          : 'border-border/80 bg-background/60 text-foreground hover:bg-accent',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Tag className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                        <span className="truncate">{tag.name}</span>
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      )}
                    </button>
                  )
                })
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1 w-full gap-1.5"
                onClick={() => {
                  hapticTap()
                  const target = {
                    reference: editingHighlightKeys.reference,
                    keys: editingHighlightKeys.keys,
                    currentTagIds: editingHighlightCurrentTagIds,
                  }
                  setEditingHighlightKeys(null)
                  openNewTag(target)
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Tag</span>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={manageTagsOpen} onOpenChange={setManageTagsOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif">Highlight Tags</DialogTitle>
            <DialogDescription>
              Apply one or more tags to any highlighted Scripture passage.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {tags.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">
                No tags created yet.
              </p>
            ) : (
              tags.map((tag) => {
                const count = tagCounts.get(tag.id) ?? 0
                return (
                  <div
                    key={tag.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Tag className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                      <span className="truncate font-medium text-foreground">{tag.name}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${tag.name}`}
                        onClick={() => {
                          hapticTap()
                          openEditTag(tag)
                        }}
                        className="h-7 w-7 shrink-0 text-muted-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-1.5"
              onClick={() => {
                hapticTap()
                openNewTag()
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Tag</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <HighlightTagDialog
        open={tagEditorOpen}
        onOpenChange={(open) => {
          setTagEditorOpen(open)
          if (!open) setPendingAttachTarget(null)
        }}
        editingTag={editingTag}
        onSave={handleSaveTag}
        onDelete={async (id) => {
          const tagName = tagMap.get(id)?.name
          await deleteTag(id)
          if (tagName) {
            showToast({ message: `Deleted tag “${tagName}”` })
          }
        }}
      />
    </div>
  )
}
