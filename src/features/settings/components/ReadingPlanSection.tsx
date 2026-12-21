import { useState } from 'react'
import { BookOpen, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react'
import { ReadingTracksSelector } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { usePreferences } from '@/contexts/preferences-context'
import {
  BIBLE_BOOKS,
  NT_BOOKS,
  OT_BOOKS,
  type BibleBook,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { getCustomPlanStatus } from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatShortDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const TESTAMENT_OPTIONS: ReadonlyArray<SegmentedControlOption<Testament>> = [
  { value: 'OT', label: 'Old Testament' },
  { value: 'NT', label: 'New Testament' },
]

interface BookPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeBookId: string | null
  onSelectBook: (book: BibleBook) => void
}

function BookPickerDialog({
  open,
  onOpenChange,
  activeBookId,
  onSelectBook,
}: BookPickerDialogProps) {
  const [testament, setTestament] = useState<Testament>('NT')
  const [query, setQuery] = useState('')

  const trimmed = query.trim().toLowerCase()
  const books = trimmed
    ? BIBLE_BOOKS.filter(
        (b) =>
          b.name.toLowerCase().includes(trimmed) || b.bookId.toLowerCase().includes(trimmed),
      )
    : testament === 'OT'
      ? OT_BOOKS
      : NT_BOOKS

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setQuery('')
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col p-5">
        <DialogHeader className="shrink-0">
          <DialogTitle>{activeBookId ? 'Change Custom Book' : 'Add a Book Plan'}</DialogTitle>
          <DialogDescription>
            Choose a book to read one chapter per day starting today.
            {activeBookId ? ' This replaces your current custom plan.' : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
          <div className="relative shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter books…"
              aria-label="Filter Bible books"
              className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => {
                  hapticTap()
                  setQuery('')
                }}
                className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {!trimmed && (
            <div className="shrink-0">
              <SegmentedControl
                ariaLabel="Testament"
                options={TESTAMENT_OPTIONS}
                value={testament}
                onChange={setTestament}
              />
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
            {books.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No matching books found.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {books.map((book) => {
                  const isCurrent = book.bookId === activeBookId
                  return (
                    <button
                      key={book.bookId}
                      type="button"
                      aria-current={isCurrent ? 'true' : undefined}
                      onClick={() => {
                        hapticTap()
                        onSelectBook(book)
                        setQuery('')
                        onOpenChange(false)
                      }}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                        isCurrent
                          ? 'border-primary bg-primary/10 font-semibold text-primary'
                          : 'border-transparent bg-muted/40 text-foreground hover:bg-accent',
                      )}
                    >
                      <span className="truncate">{book.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums opacity-65">
                        {book.chapters} ch
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CustomReadingPlanControl() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const todayKey = useTodayDateKey()
  const [pickerOpen, setPickerOpen] = useState(false)

  const plan = readingSettings.customReadingPlan
  const status = plan ? getCustomPlanStatus(plan, parseDateKey(todayKey)) : null
  const startedLabel = plan ? formatShortDate(parseDateKey(plan.startDateKey).getTime()) : ''

  const statusText = status
    ? status.state === 'completed'
      ? `Completed · ${status.book.chapters} ${status.book.chapters === 1 ? 'chapter' : 'chapters'}`
      : status.state === 'upcoming'
        ? `Starts ${startedLabel} · ${status.book.chapters} ${status.book.chapters === 1 ? 'chapter' : 'chapters'}`
        : `Chapter ${status.chapter} of ${status.book.chapters} · Started ${startedLabel}`
    : null

  const canRestart = Boolean(
    status && (status.state === 'completed' || (status.chapter !== null && status.chapter > 1)),
  )

  return (
    <div className="space-y-2.5 border-t pt-5">
      <div className="space-y-0.5">
        <span className="block text-sm font-medium leading-none">Custom Book Plan</span>
        <p className="text-xs text-muted-foreground">
          Add one book of the Bible to read chapter by chapter each day.
        </p>
      </div>

      {plan && status ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <span className="block truncate text-sm font-medium text-foreground">
                {status.book.name}
              </span>
              {statusText && (
                <p className="text-xs text-muted-foreground">{statusText}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {canRestart && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  hapticTap()
                  void updateReadingSettings({
                    customReadingPlan: { bookId: status.book.bookId, startDateKey: todayKey },
                  })
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restart</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              onClick={() => {
                hapticTap()
                setPickerOpen(true)
              }}
            >
              Change
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              aria-label={`Remove ${status.book.name} custom plan`}
              onClick={() => {
                hapticTap()
                void updateReadingSettings({ customReadingPlan: null })
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full justify-center gap-1.5 border-dashed py-5 text-muted-foreground hover:text-foreground"
          onClick={() => {
            hapticTap()
            setPickerOpen(true)
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add a Book Plan</span>
        </Button>
      )}

      <BookPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        activeBookId={plan?.bookId ?? null}
        onSelectBook={(book) => {
          void updateReadingSettings({
            customReadingPlan: { bookId: book.bookId, startDateKey: todayKey },
          })
        }}
      />
    </div>
  )
}

export function ReadingPlanSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Reading Schedule</CardTitle>
        <CardDescription>
          Everyone follows the same daily schedule. Choose which readings to include or add a
          custom book plan.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ReadingTracksSelector />
        <CustomReadingPlanControl />
      </CardContent>
    </Card>
  )
}
