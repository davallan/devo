import { useMemo, useState } from 'react'
import {
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ListOrdered,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  BIBLE_BOOKS,
  NT_BOOKS,
  OT_BOOKS,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import {
  clampCustomChaptersPerDay,
  type CustomPlanOrderMode,
  type CustomReadingPlan,
  getCustomPlanBooks,
  getCustomPlanStats,
  getDailyReading,
  MAX_CUSTOM_CHAPTERS_PER_DAY,
  MIN_CUSTOM_CHAPTERS_PER_DAY,
  sortBookIdsCanonically,
} from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { isValidDateKey, parseDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type BookFilterTab = 'ALL' | Testament

const ORDER_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<CustomPlanOrderMode>> = [
  { value: 'consecutive', label: 'Consecutive', icon: ListOrdered },
  { value: 'parallel', label: 'Parallel', icon: Columns2 },
]

const TESTAMENT_FILTER_OPTIONS: ReadonlyArray<SegmentedControlOption<BookFilterTab>> = [
  { value: 'ALL', label: 'All (66)' },
  { value: 'OT', label: 'OT (39)' },
  { value: 'NT', label: 'NT (27)' },
]

const CHAPTER_PRESETS = [1, 2, 3, 4, 5] as const

const BOOK_PRESETS: ReadonlyArray<{ label: string; bookIds: readonly string[] }> = [
  { label: 'Gospels', bookIds: ['MAT', 'MRK', 'LUK', 'JHN'] },
  { label: 'Psalms & Proverbs', bookIds: ['PSA', 'PRO'] },
  {
    label: 'Paul’s Letters',
    bookIds: [
      'ROM',
      '1CO',
      '2CO',
      'GAL',
      'EPH',
      'PHP',
      'COL',
      '1TH',
      '2TH',
      '1TI',
      '2TI',
      'TIT',
      'PHM',
    ],
  },
  { label: 'New Testament', bookIds: NT_BOOKS.map((b) => b.bookId) },
  { label: 'Old Testament', bookIds: OT_BOOKS.map((b) => b.bookId) },
  { label: 'Whole Bible', bookIds: BIBLE_BOOKS.map((b) => b.bookId) },
]

interface CustomReadingPlanFormProps {
  initialPlan: CustomReadingPlan | null
  onSave: (plan: CustomReadingPlan) => void
  onCancel: () => void
}

function CustomReadingPlanForm({
  initialPlan,
  onSave,
  onCancel,
}: CustomReadingPlanFormProps) {
  const todayKey = useTodayDateKey()

  const [bookIds, setBookIds] = useState<string[]>(() => initialPlan?.bookIds ?? [])
  const [chaptersPerDay, setChaptersPerDay] = useState<number>(
    () => initialPlan?.chaptersPerDay ?? 1,
  )
  const [orderMode, setOrderMode] = useState<CustomPlanOrderMode>(
    () => initialPlan?.orderMode ?? 'consecutive',
  )
  const [startDate, setStartDate] = useState<string>(() => initialPlan?.startDate ?? todayKey)
  const [testamentFilter, setTestamentFilter] = useState<BookFilterTab>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  const selectedBookIdsSet = useMemo(() => new Set(bookIds), [bookIds])
  const selectedBooks = useMemo(() => getCustomPlanBooks(bookIds), [bookIds])
  const canonicalOrder = useMemo(() => sortBookIdsCanonically(bookIds), [bookIds])
  const isCanonicalOrder = useMemo(
    () =>
      bookIds.length === canonicalOrder.length &&
      bookIds.every((id, idx) => id === canonicalOrder[idx]),
    [bookIds, canonicalOrder],
  )

  const trimmedQuery = searchQuery.trim().toLowerCase()
  const filteredBooks = useMemo(() => {
    const base =
      testamentFilter === 'OT'
        ? OT_BOOKS
        : testamentFilter === 'NT'
          ? NT_BOOKS
          : BIBLE_BOOKS
    if (!trimmedQuery) return base
    return base.filter(
      (b) =>
        b.name.toLowerCase().includes(trimmedQuery) ||
        b.bookId.toLowerCase().includes(trimmedQuery),
    )
  }, [testamentFilter, trimmedQuery])

  const validStartDate = isValidDateKey(startDate) ? startDate : todayKey

  const draftPlan: CustomReadingPlan | null = useMemo(() => {
    if (bookIds.length === 0) return null
    return {
      bookIds,
      chaptersPerDay: clampCustomChaptersPerDay(chaptersPerDay),
      orderMode,
      startDate: validStartDate,
    }
  }, [bookIds, chaptersPerDay, orderMode, validStartDate])

  const stats = useMemo(
    () =>
      draftPlan
        ? getCustomPlanStats(draftPlan)
        : { books: [], totalChapters: 0, totalDays: 0, dailyChapters: 0 },
    [draftPlan],
  )

  const dayOnePreview = useMemo(() => {
    if (!draftPlan) return null
    const reading = getDailyReading(parseDateKey(draftPlan.startDate), {
      showOt: false,
      showWisdom: false,
      showNt: false,
      readingPlanMode: 'custom',
      customReadingPlan: draftPlan,
    })
    return reading.passages
  }, [draftPlan])

  const toggleBook = (bookId: string) => {
    hapticTap()
    setBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId],
    )
  }

  const moveBook = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= bookIds.length) return
    hapticTap()
    setBookIds((prev) => {
      const copy = [...prev]
      const [moved] = copy.splice(index, 1)
      copy.splice(nextIndex, 0, moved)
      return copy
    })
  }

  const applyPreset = (presetBookIds: readonly string[]) => {
    hapticTap()
    setBookIds([...presetBookIds])
  }

  const handleSave = () => {
    if (!draftPlan) return
    hapticSuccess()
    onSave(draftPlan)
  }

  const isParallelMulti = orderMode === 'parallel' && selectedBooks.length > 1

  return (
    <>
      <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
        <DialogTitle className="font-serif text-lg">Custom Reading Plan</DialogTitle>
        <DialogDescription>
          Pick your books, set daily chapters, and read consecutively or in parallel.
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {/* Reading Order Mode */}
        <div className="space-y-2">
          <SegmentedControl
            label="Reading Order"
            options={ORDER_MODE_OPTIONS}
            value={orderMode}
            onChange={setOrderMode}
          />
          <p className="text-xs text-muted-foreground">
            {orderMode === 'consecutive'
              ? 'Read selected books back-to-back in the order you choose.'
              : 'Read each selected book side by side as separate daily passages.'}
          </p>
        </div>

        {/* Daily Pace */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium leading-none">
              {orderMode === 'parallel' ? 'Chapters per Book / Day' : 'Chapters per Day'}
            </span>
            {isParallelMulti && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {stats.dailyChapters} {stats.dailyChapters === 1 ? 'chapter' : 'chapters'}/day total
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border bg-background">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-r-none"
                disabled={chaptersPerDay <= MIN_CUSTOM_CHAPTERS_PER_DAY}
                aria-label="Decrease chapters per day"
                onClick={() => {
                  hapticTap()
                  setChaptersPerDay((prev) =>
                    clampCustomChaptersPerDay(prev - 1),
                  )
                }}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <span
                className="min-w-10 px-2 text-center text-sm font-semibold tabular-nums"
                aria-live="polite"
              >
                {chaptersPerDay}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-l-none"
                disabled={chaptersPerDay >= MAX_CUSTOM_CHAPTERS_PER_DAY}
                aria-label="Increase chapters per day"
                onClick={() => {
                  hapticTap()
                  setChaptersPerDay((prev) =>
                    clampCustomChaptersPerDay(prev + 1),
                  )
                }}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CHAPTER_PRESETS.map((count) => {
                const active = chaptersPerDay === count
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      hapticTap()
                      setChaptersPerDay(count)
                    }}
                    className={cn(
                      'h-8 min-w-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium tabular-nums transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {count}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Start Date */}
        <div className="space-y-2">
          <label
            htmlFor="custom-plan-start-date"
            className="block text-sm font-medium leading-none"
          >
            Start Date
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="custom-plan-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-auto min-w-[10.5rem] tabular-nums"
            />
            {startDate !== todayKey && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  setStartDate(todayKey)
                }}
              >
                Today
              </Button>
            )}
          </div>
        </div>

        {/* Selected Books Tray */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium leading-none">
              Books{selectedBooks.length > 0 ? ` (${selectedBooks.length})` : ''}
            </span>
            {selectedBooks.length > 0 && (
              <div className="flex items-center gap-2">
                {orderMode === 'consecutive' && !isCanonicalOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap()
                      setBookIds(canonicalOrder)
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    Sort canonically
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setBookIds([])
                  }}
                  className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {selectedBooks.length > 0 && (
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border bg-muted/30 p-2">
              {selectedBooks.map((book, index) => (
                <span
                  key={book.bookId}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 py-1 pl-2 pr-1 text-xs font-medium text-foreground"
                >
                  {orderMode === 'consecutive' && selectedBooks.length > 1 && (
                    <span className="text-[10px] font-semibold text-primary tabular-nums">
                      {index + 1}.
                    </span>
                  )}
                  <span>{book.name}</span>
                  {orderMode === 'consecutive' && selectedBooks.length > 1 && (
                    <span className="ml-0.5 inline-flex items-center">
                      <button
                        type="button"
                        disabled={index === 0}
                        aria-label={`Move ${book.name} earlier`}
                        onClick={() => moveBook(index, -1)}
                        className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={index === selectedBooks.length - 1}
                        aria-label={`Move ${book.name} later`}
                        onClick={() => moveBook(index, 1)}
                        className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${book.name}`}
                    onClick={() => toggleBook(book.bookId)}
                    className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background/70 hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {orderMode === 'parallel' && selectedBooks.length > 5 && (
            <p className="text-xs text-muted-foreground">
              Reading {selectedBooks.length} books in parallel schedules {selectedBooks.length}{' '}
              passages each day. Switch to Consecutive for a single combined reading.
            </p>
          )}

          {/* Quick Book Presets */}
          <div className="flex flex-wrap gap-1.5">
            {BOOK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset.bookIds)}
                className="cursor-pointer rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent/50 hover:text-foreground"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Search + Testament Filter */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search books..."
                aria-label="Search books of the Bible"
                className="h-9 pl-8 text-sm"
              />
            </div>

            <SegmentedControl
              ariaLabel="Filter by testament"
              options={TESTAMENT_FILTER_OPTIONS}
              value={testamentFilter}
              onChange={setTestamentFilter}
              size="sm"
            />
          </div>

          {/* Book Selection Grid */}
          <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border bg-background/50 p-2 sm:grid-cols-3">
            {filteredBooks.length === 0 ? (
              <p className="col-span-full py-6 text-center text-xs text-muted-foreground">
                No books match “{searchQuery.trim()}”.
              </p>
            ) : (
              filteredBooks.map((book) => {
                const isSelected = selectedBookIdsSet.has(book.bookId)
                const orderPosition = isSelected ? bookIds.indexOf(book.bookId) + 1 : -1
                return (
                  <button
                    key={book.bookId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleBook(book.bookId)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left transition-colors',
                      isSelected
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border/70 bg-card text-foreground hover:bg-accent/50',
                    )}
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-medium leading-tight">
                        {book.name}
                      </span>
                      <span className="block text-[10px] text-muted-foreground tabular-nums">
                        {book.chapters} {book.chapters === 1 ? 'ch' : 'chs'}
                      </span>
                    </div>
                    {isSelected && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground tabular-nums">
                        {orderMode === 'consecutive' && bookIds.length > 1 ? (
                          orderPosition
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Sticky Live Preview & Save Footer */}
      <div className="shrink-0 space-y-3 border-t bg-card px-5 py-4">
        <div className="rounded-lg border bg-muted/35 px-3 py-2.5 text-xs">
          {draftPlan && dayOnePreview ? (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-foreground tabular-nums">
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  {stats.books.length} {stats.books.length === 1 ? 'book' : 'books'} ·{' '}
                  {stats.totalChapters} {stats.totalChapters === 1 ? 'chapter' : 'chapters'} ·{' '}
                  {isParallelMulti ? `up to ${stats.totalDays}` : stats.totalDays}{' '}
                  {stats.totalDays === 1 ? 'day' : 'days'}
                </span>
              </div>
              <p className="truncate text-muted-foreground">
                Day 1:{' '}
                <span className="font-medium text-foreground">
                  {dayOnePreview
                    .slice(0, 3)
                    .map((p) => p.reference)
                    .join(' · ')}
                  {dayOnePreview.length > 3 ? ` + ${dayOnePreview.length - 3} more` : ''}
                </span>
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">
              Select at least one book above to preview your custom reading schedule.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" disabled={!draftPlan} onClick={handleSave}>
            Save Plan
          </Button>
        </div>
      </div>
    </>
  )
}

export interface CustomReadingPlanDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialPlan: CustomReadingPlan | null
  onSave: (plan: CustomReadingPlan) => void
}

/** Modal builder allowing users to pick Bible books, chapters/day, and consecutive or parallel order. */
export function CustomReadingPlanDialog({
  open,
  onOpenChange,
  initialPlan,
  onSave,
}: CustomReadingPlanDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88dvh] max-w-xl flex-col gap-0 overflow-hidden p-0">
        {open && (
          <CustomReadingPlanForm
            initialPlan={initialPlan}
            onCancel={() => onOpenChange(false)}
            onSave={(plan) => {
              onSave(plan)
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
