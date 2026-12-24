import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Highlighter,
  Pencil,
  Plus,
  Tags,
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
import { useToast } from '@/contexts/toast-context'
import { HighlightCategoryDialog } from '@/features/bible/components/HighlightCategoryDialog'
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
  getHighlightSwatchClass,
  groupBibleHighlights,
  type GroupedBibleHighlight,
  type HighlightCategory,
  type HighlightColorKey,
} from '@/features/bible/lib/highlights'
import { formatShortDate } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type CategoryFilter = 'all' | 'default' | string
type SortOrder = 'recent' | 'canonical'

const PAGE_SIZE = 30

export function BibleHighlightsPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const { showToast } = useToast()

  const {
    categories,
    categoryMap,
    bibleHighlights,
    loading,
    error,
    setBibleHighlights,
    removeBibleHighlights,
    createCategory,
    updateCategory,
    deleteCategory,
  } = useHighlights()

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<HighlightCategory | null>(null)
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false)
  const [recategorizing, setRecategorizing] = useState<GroupedBibleHighlight | null>(null)
  const [pendingAssignTarget, setPendingAssignTarget] = useState<GroupedBibleHighlight | null>(null)

  const validCategoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories])
  const effectiveCategoryFilter =
    categoryFilter === 'all' || categoryFilter === 'default' || validCategoryIds.has(categoryFilter)
      ? categoryFilter
      : 'all'

  const filterKey = `${effectiveCategoryFilter}|${sortOrder}`
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey)
    setLimit(PAGE_SIZE)
  }

  const groupedHighlights = useMemo(
    () => groupBibleHighlights(bibleHighlights, validCategoryIds),
    [bibleHighlights, validCategoryIds],
  )

  const totalCount = groupedHighlights.length

  const { defaultCount, categoryCounts } = useMemo(() => {
    let defCount = 0
    const counts = new Map<string, number>()
    for (const item of groupedHighlights) {
      if (item.categoryId === null) {
        defCount += 1
      } else {
        counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1)
      }
    }
    return { defaultCount: defCount, categoryCounts: counts }
  }, [groupedHighlights])

  const filteredItems = useMemo(() => {
    const filtered = groupedHighlights.filter((item) => {
      if (effectiveCategoryFilter === 'default') return item.categoryId === null
      if (effectiveCategoryFilter !== 'all') return item.categoryId === effectiveCategoryFilter
      return true
    })

    if (sortOrder === 'canonical') {
      return [...filtered].sort((a, b) => a.canonicalOrder - b.canonicalOrder)
    }
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [groupedHighlights, effectiveCategoryFilter, sortOrder])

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

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  const openNewCategory = (assignTo?: GroupedBibleHighlight | null) => {
    setEditingCategory(null)
    setPendingAssignTarget(assignTo ?? null)
    setCategoryEditorOpen(true)
  }

  const openEditCategory = (cat: HighlightCategory) => {
    setEditingCategory(cat)
    setPendingAssignTarget(null)
    setCategoryEditorOpen(true)
  }

  const handleSaveCategory = async (name: string, color: HighlightColorKey) => {
    if (editingCategory) {
      await updateCategory(editingCategory.id, name, color)
      showToast({ message: `Updated category “${name}”` })
    } else {
      const created = await createCategory(name, color)
      if (pendingAssignTarget) {
        await setBibleHighlights(pendingAssignTarget.keys, created.id)
        showToast({ message: `Moved ${pendingAssignTarget.reference} to ${created.name}` })
        setPendingAssignTarget(null)
      } else {
        showToast({ message: `Created category “${created.name}”` })
      }
    }
  }

  const handleRecategorize = async (target: GroupedBibleHighlight, nextCategoryId: string | null) => {
    setRecategorizing(null)
    if (target.categoryId === nextCategoryId) return
    await setBibleHighlights(target.keys, nextCategoryId)
    const label = nextCategoryId ? (categoryMap.get(nextCategoryId)?.name ?? 'Default') : 'Default'
    showToast({ message: `Moved ${target.reference} to ${label}` })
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
          await setBibleHighlights(hl.keys, hl.categoryId, { timestampsMs: savedTimestamps })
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
                Tap any verse in Scripture to highlight it with your theme color or a custom
                category.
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

          {categories.length > 0 && (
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
                <span>All</span>
                <span className="tabular-nums opacity-70">{totalCount}</span>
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
                <span className="tabular-nums opacity-70">{defaultCount}</span>
              </button>

              {categories.map((cat) => {
                const count = categoryCounts.get(cat.id) ?? 0
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={effectiveCategoryFilter === cat.id}
                    onClick={() => {
                      hapticTap()
                      setCategoryFilter(cat.id)
                    }}
                    className={cn(
                      'inline-flex h-7 max-w-[11rem] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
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
                    <span className="shrink-0 tabular-nums opacity-70">{count}</span>
                  </button>
                )
              })}
            </div>
          )}

          {filteredItems.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  No highlights in this category yet.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              <Card>
                <div className="divide-y divide-border">
                  {visibleItems.map((hl) => {
                  const category = hl.categoryId ? categoryMap.get(hl.categoryId) : undefined
                  const color = category ? category.color : 'default'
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

                          <button
                            type="button"
                            onClick={() => {
                              hapticTap()
                              setRecategorizing(hl)
                            }}
                            aria-label={`Change category for ${hl.reference} (currently ${category ? category.name : 'Default'})`}
                            title="Change category"
                            className="inline-flex h-5 max-w-[9.5rem] cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-muted/60 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground"
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                'h-2 w-2 shrink-0 rounded-full',
                                getHighlightSwatchClass(color),
                              )}
                            />
                            <span className="truncate">{category ? category.name : 'Default'}</span>
                            <ChevronDown className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                          </button>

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
                                <span data-highlight={color}>{text}</span>
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">Loading text…</span>
                            )}
                          </p>
                        </Link>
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

      <Dialog open={Boolean(recategorizing)} onOpenChange={(open) => !open && setRecategorizing(null)}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="font-serif">Change Category</DialogTitle>
            {recategorizing && (
              <DialogDescription>{recategorizing.reference}</DialogDescription>
            )}
          </DialogHeader>

          {recategorizing && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  hapticTap()
                  void handleRecategorize(recategorizing, null)
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm transition-colors',
                  recategorizing.categoryId === null
                    ? 'border-primary/40 bg-primary/10 font-medium text-foreground'
                    : 'border-border/80 bg-background/60 text-foreground hover:bg-accent',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn('h-3 w-3 rounded-full', getHighlightSwatchClass('default'))}
                  />
                  <span>Default</span>
                </span>
                {recategorizing.categoryId === null && (
                  <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                )}
              </button>

              {categories.map((cat) => {
                const isSelected = recategorizing.categoryId === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      void handleRecategorize(recategorizing, cat.id)
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                      isSelected
                        ? 'border-primary/40 bg-primary/10 font-medium text-foreground'
                        : 'border-border/80 bg-background/60 text-foreground hover:bg-accent',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-3 w-3 shrink-0 rounded-full',
                          getHighlightSwatchClass(cat.color),
                        )}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                )
              })}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1 w-full gap-1.5"
                onClick={() => {
                  hapticTap()
                  const target = recategorizing
                  setRecategorizing(null)
                  openNewCategory(target)
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Category</span>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={manageCategoriesOpen} onOpenChange={setManageCategoriesOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif">Highlight Categories</DialogTitle>
            <DialogDescription>
              Create custom categories with distinct colors for Scripture highlights.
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
              <span className="text-xs tabular-nums text-muted-foreground">
                Theme · {defaultCount}
              </span>
            </div>

            {categories.map((cat) => {
              const count = categoryCounts.get(cat.id) ?? 0
              return (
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
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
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
                </div>
              )
            })}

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
        onOpenChange={(open) => {
          setCategoryEditorOpen(open)
          if (!open) setPendingAssignTarget(null)
        }}
        editingCategory={editingCategory}
        onSave={handleSaveCategory}
        onDelete={async (id) => {
          const catName = categoryMap.get(id)?.name
          await deleteCategory(id)
          if (catName) {
            showToast({ message: `Deleted category “${catName}”` })
          }
        }}
      />
    </div>
  )
}
