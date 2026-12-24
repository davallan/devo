import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowUpDown,
  Highlighter,
  Pencil,
  Plus,
  Tags,
  Trash2,
} from 'lucide-react'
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
import { SegmentedControl } from '@/components/ui/segmented-control'
import { HighlightCategoryDialog } from '@/features/bible/components/HighlightCategoryDialog'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { bibleChapterQueryKey } from '@/features/bible/hooks/useBibleChapter'
import { useHighlights } from '@/features/bible/hooks/useHighlights'
import {
  getDevotionalSentenceMap,
  parseSpurgeonEntry,
  useAllSpurgeonDevotionals,
} from '@/features/bible/hooks/useSpurgeonDevotional'
import {
  type BsbPassageResult,
  extractChapterVerseText,
  fetchBsbPassage,
} from '@/features/bible/lib/bsbApi'
import {
  getHighlightSwatchClass,
  groupBibleHighlights,
  groupDevotionalHighlights,
  type GroupedBibleHighlight,
  type GroupedDevotionalHighlight,
  type HighlightCategory,
  type HighlightColorKey,
} from '@/features/bible/lib/highlights'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatShortDate, shiftDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type SourceFilter = 'all' | 'bible' | 'devo'
type CategoryFilter = 'all' | 'default' | string
type SortOrder = 'recent' | 'canonical'

const SOURCE_OPTIONS: ReadonlyArray<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'bible', label: 'Scripture' },
  { value: 'devo', label: 'Devotionals' },
]

function resolveDevotionalDateKey(monthDay: string, maxDateKey: string): string {
  const maxYear = Number.parseInt(maxDateKey.slice(0, 4), 10)
  if (monthDay === '02-29') {
    let year = maxYear
    while (
      !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ||
      `${year}-02-29` > maxDateKey
    ) {
      year -= 1
    }
    return `${year}-02-29`
  }
  const candidate = `${maxYear}-${monthDay}`
  return candidate <= maxDateKey ? candidate : `${maxYear - 1}-${monthDay}`
}

type UnifiedHighlightItem =
  | { kind: 'bible'; item: GroupedBibleHighlight }
  | { kind: 'devo'; item: GroupedDevotionalHighlight }

export function BibleHighlightsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const todayKey = useTodayDateKey()
  const tomorrowKey = shiftDateKey(todayKey, 1)

  const {
    categories,
    categoryMap,
    bibleHighlights,
    devoHighlights,
    loading,
    error,
    removeBibleHighlights,
    removeDevoHighlights,
    createCategory,
    updateCategory,
    deleteCategory,
  } = useHighlights()

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<HighlightCategory | null>(null)
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false)

  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories])
  const effectiveCategoryFilter =
    categoryFilter === 'all' || categoryFilter === 'default' || validCategoryIds.has(categoryFilter)
      ? categoryFilter
      : 'all'

  const groupedBible = useMemo(
    () => groupBibleHighlights(bibleHighlights, validCategoryIds),
    [bibleHighlights, validCategoryIds],
  )
  const groupedDevo = useMemo(
    () => groupDevotionalHighlights(devoHighlights),
    [devoHighlights],
  )

  const totalCount = groupedBible.length + groupedDevo.length

  // Load distinct Bible chapters needed to display highlighted verse text offline-first.
  const distinctChapters = useMemo(() => {
    const seen = new Map<string, { bookId: string; chapter: number }>()
    for (const item of groupedBible) {
      const key = `${item.bookId}:${item.chapter}`
      if (!seen.has(key)) {
        seen.set(key, { bookId: item.bookId, chapter: item.chapter })
      }
    }
    return Array.from(seen.values())
  }, [groupedBible])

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

  const { data: spurgeonEntries } = useAllSpurgeonDevotionals(groupedDevo.length > 0)

  const devoSentenceMaps = useMemo(() => {
    const map = new Map<string, Map<number, string>>()
    if (!spurgeonEntries || groupedDevo.length === 0) return map
    const needed = new Set(groupedDevo.map((g) => `${g.month}-${g.day}-${g.time}`))
    for (const raw of spurgeonEntries) {
      const key = `${raw.month}-${raw.day}-${raw.time}`
      if (!needed.has(key)) continue
      const parsed = parseSpurgeonEntry(raw)
      if (parsed) {
        map.set(key, getDevotionalSentenceMap(parsed))
      }
    }
    return map
  }, [spurgeonEntries, groupedDevo])

  const filteredItems = useMemo(() => {
    const items: UnifiedHighlightItem[] = []

    if (sourceFilter !== 'devo') {
      for (const item of groupedBible) {
        if (effectiveCategoryFilter === 'default' && item.categoryId !== null) continue
        if (
          effectiveCategoryFilter !== 'all' &&
          effectiveCategoryFilter !== 'default' &&
          item.categoryId !== effectiveCategoryFilter
        ) {
          continue
        }
        items.push({ kind: 'bible', item })
      }
    }

    if (sourceFilter !== 'bible' && effectiveCategoryFilter === 'all') {
      for (const item of groupedDevo) {
        items.push({ kind: 'devo', item })
      }
    }

    if (sortOrder === 'canonical') {
      items.sort((a, b) => {
        if (a.kind === 'bible' && b.kind === 'bible') {
          return a.item.canonicalOrder - b.item.canonicalOrder
        }
        if (a.kind === 'devo' && b.kind === 'devo') {
          if (a.item.month !== b.item.month) return a.item.month - b.item.month
          if (a.item.day !== b.item.day) return a.item.day - b.item.day
          if (a.item.time !== b.item.time) return a.item.time === 'am' ? -1 : 1
          return (a.item.sentenceIndices[0] ?? 0) - (b.item.sentenceIndices[0] ?? 0)
        }
        return a.kind === 'bible' ? -1 : 1
      })
    } else {
      items.sort((a, b) => b.item.updatedAt - a.item.updatedAt)
    }

    return items
  }, [groupedBible, groupedDevo, sourceFilter, effectiveCategoryFilter, sortOrder])

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  const openNewCategory = () => {
    setEditingCategory(null)
    setCategoryEditorOpen(true)
  }

  const openEditCategory = (cat: HighlightCategory) => {
    setEditingCategory(cat)
    setCategoryEditorOpen(true)
  }

  const handleSaveCategory = async (name: string, color: HighlightColorKey) => {
    if (editingCategory) {
      await updateCategory(editingCategory.id, name, color)
    } else {
      await createCategory(name, color)
    }
  }

  const subtitle =
    totalCount === 0
      ? 'Highlighted Scripture and devotionals'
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
                setManageCategoriesOpen(true)
              }}
              aria-label="Manage highlight categories"
            >
              <Tags className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Categories</span>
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
                Tap any verse in Scripture or sentence in Morning &amp; Evening to highlight it.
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
            <SegmentedControl
              ariaLabel="Highlight source filter"
              options={SOURCE_OPTIONS}
              value={sourceFilter}
              onChange={(next) => {
                setSourceFilter(next)
                if (next === 'devo') {
                  setCategoryFilter('all')
                }
              }}
            />

            {sourceFilter !== 'devo' && categories.length > 0 && (
              <div
                role="group"
                aria-label="Filter by category"
                className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <button
                  type="button"
                  aria-pressed={effectiveCategoryFilter === 'all'}
                  onClick={() => {
                    hapticTap()
                    setCategoryFilter('all')
                  }}
                  className={cn(
                    'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
                    effectiveCategoryFilter === 'all'
                      ? 'border-primary bg-primary/15 font-medium text-foreground'
                      : 'border-border/80 bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  All
                </button>

                <button
                  type="button"
                  aria-pressed={effectiveCategoryFilter === 'default'}
                  onClick={() => {
                    hapticTap()
                    setCategoryFilter('default')
                  }}
                  className={cn(
                    'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
                    effectiveCategoryFilter === 'default'
                      ? 'border-primary bg-primary/15 font-medium text-foreground'
                      : 'border-border/80 bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn('h-2.5 w-2.5 rounded-full', getHighlightSwatchClass('default'))}
                  />
                  <span>Default</span>
                </button>

                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={effectiveCategoryFilter === cat.id}
                    onClick={() => {
                      hapticTap()
                      setCategoryFilter(cat.id)
                    }}
                    className={cn(
                      'inline-flex h-7 max-w-[10rem] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
                      effectiveCategoryFilter === cat.id
                        ? 'border-primary bg-primary/15 font-medium text-foreground'
                        : 'border-border/80 bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-2.5 w-2.5 shrink-0 rounded-full',
                        getHighlightSwatchClass(cat.color),
                      )}
                    />
                    <span className="truncate">{cat.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredItems.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  No highlights match the current filter.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <div className="divide-y divide-border">
                {filteredItems.map((entry) => {
                  if (entry.kind === 'bible') {
                    const hl = entry.item
                    const category = hl.categoryId ? categoryMap.get(hl.categoryId) : undefined
                    const color = category ? category.color : 'default'
                    const passage = chapterDataByKey.get(`${hl.bookId}:${hl.chapter}`)
                    const chapter = passage?.chapters[0]
                    const text = chapter
                      ? extractChapterVerseText(chapter, hl.startVerse, hl.endVerse)
                      : null

                    return (
                      <div
                        key={`bible:${hl.id}`}
                        className="group relative flex items-start gap-2 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40"
                      >
                        <Link
                          to="/bible"
                          search={{
                            book: hl.bookId,
                            chapter: hl.chapter,
                            verse: hl.startVerse,
                            endVerse: hl.endVerse > hl.startVerse ? hl.endVerse : undefined,
                          }}
                          onClick={() => hapticTap()}
                          className="min-w-0 flex-1 space-y-1.5 py-3.5 pl-4 pr-2 sm:pl-5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'h-2.5 w-2.5 shrink-0 rounded-full',
                                getHighlightSwatchClass(color),
                              )}
                            />
                            <h2 className="font-serif text-sm font-semibold text-primary">
                              {hl.reference}
                            </h2>
                            {category && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {category.name}
                              </span>
                            )}
                            <span className="ml-auto text-xs text-muted-foreground">
                              {formatShortDate(hl.updatedAt)}
                            </span>
                          </div>

                          <p className="line-clamp-3 font-reading text-sm leading-relaxed text-foreground/90">
                            {text ? (
                              <span className="bible-passage">
                                <span data-highlight={color}>{text}</span>
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">Loading text…</span>
                            )}
                          </p>
                        </Link>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove highlight for ${hl.reference}`}
                          title="Remove highlight"
                          onClick={() => {
                            hapticTap()
                            void removeBibleHighlights(hl.keys)
                          }}
                          className="mr-2 mt-2.5 h-7 w-7 shrink-0 text-muted-foreground/70 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )
                  }

                  const devo = entry.item
                  const sentenceMap = devoSentenceMaps.get(
                    `${devo.month}-${devo.day}-${devo.time}`,
                  )
                  const text = sentenceMap
                    ? devo.sentenceIndices
                        .map((idx) => sentenceMap.get(idx))
                        .filter(Boolean)
                        .join(' ')
                    : null
                  const targetDateKey = resolveDevotionalDateKey(devo.monthDay, tomorrowKey)

                  return (
                    <div
                      key={`devo:${devo.id}`}
                      className="group relative flex items-start gap-2 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40"
                    >
                      <Link
                        to="/read"
                        search={{
                          date: targetDateKey,
                          passage: 'spurgeon-devotional',
                          devoTime: devo.time,
                        }}
                        onClick={() => hapticTap()}
                        className="min-w-0 flex-1 space-y-1.5 py-3.5 pl-4 pr-2 sm:pl-5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'h-2.5 w-2.5 shrink-0 rounded-full',
                              getHighlightSwatchClass('default'),
                            )}
                          />
                          <h2 className="font-serif text-sm font-semibold text-primary">
                            {devo.label}
                          </h2>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            Devotional
                          </span>
                          <span className="ml-auto text-xs text-muted-foreground">
                            {formatShortDate(devo.updatedAt)}
                          </span>
                        </div>

                        <p className="line-clamp-3 font-reading text-sm leading-relaxed text-foreground/90">
                          {text ? (
                            <span className="bible-passage">
                              <span data-highlight="default">{text}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Loading text…</span>
                          )}
                        </p>
                      </Link>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove devotional highlight from ${devo.label}`}
                        title="Remove highlight"
                        onClick={() => {
                          hapticTap()
                          void removeDevoHighlights(devo.keys)
                        }}
                        className="mr-2 mt-2.5 h-7 w-7 shrink-0 text-muted-foreground/70 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            </Card>
          )}
        </>
      )}

      <Dialog open={manageCategoriesOpen} onOpenChange={setManageCategoriesOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif">Highlight Categories</DialogTitle>
            <DialogDescription>
              Create custom categories for Scripture passages. Devotional highlights always use your
              theme color.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-sm">
              <span className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn('h-3 w-3 rounded-full', getHighlightSwatchClass('default'))}
                />
                <span className="font-medium text-foreground">Default</span>
              </span>
              <span className="text-xs text-muted-foreground">Theme color</span>
            </div>

            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-3 w-3 shrink-0 rounded-full',
                      getHighlightSwatchClass(cat.color),
                    )}
                  />
                  <span className="truncate font-medium text-foreground">{cat.name}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${cat.name}`}
                  onClick={() => {
                    hapticTap()
                    openEditCategory(cat)
                  }}
                  className="h-7 w-7 shrink-0 text-muted-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-1.5"
              onClick={() => {
                hapticTap()
                openNewCategory()
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Category</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <HighlightCategoryDialog
        open={categoryEditorOpen}
        onOpenChange={setCategoryEditorOpen}
        editingCategory={editingCategory}
        onSave={handleSaveCategory}
        onDelete={deleteCategory}
      />
    </div>
  )
}
