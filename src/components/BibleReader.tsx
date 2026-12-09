import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Loader2,
  NotebookPen,
  RefreshCw,
  TextSelect,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateKey, getDailyReading } from '@/data/readingPlan'
import { useReadingProgress } from '@/hooks/useReadingProgress'
import type { ReadingSettings } from '@/hooks/useReadingSettings'
import { useReflections } from '@/hooks/useReflections'
import {
  extractVerseAtPoint,
  extractVerseRange,
  fetchEsvPassage,
  getStoredEsvApiKey,
  highlightVerseNodes,
  persistEsvApiKey,
  setHoveredVerseHighlight,
  type EsvPassageResult,
  type ExtractedVerse,
} from '@/lib/esv'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface BibleReaderProps {
  readingSettings: ReadingSettings
}

export function BibleReader({ readingSettings }: BibleReaderProps) {
  const { user } = useAuth()
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date())
  const dateKey = formatDateKey(selectedDate)
  const todayKey = formatDateKey(new Date())
  const { completedIds, togglePassage, planId } = useReadingProgress(dateKey)
  const { currentEntry: todayReflection, saveReflection } = useReflections(todayKey)
  const dailyReading = getDailyReading(selectedDate, planId)

  const [activePassageId, setActivePassageId] = useState<string>(dailyReading.passages[0]?.id ?? 'ot')
  const [passageData, setPassageData] = useState<EsvPassageResult | null>(null)
  const [loadingPassage, setLoadingPassage] = useState(false)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const passageContainerRef = useRef<HTMLDivElement | null>(null)
  const verseMenuRef = useRef<HTMLDivElement | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const [verseMenu, setVerseMenu] = useState<{ verse: ExtractedVerse; x: number; y: number } | null>(null)
  const [rangeAnchor, setRangeAnchor] = useState<ExtractedVerse | null>(null)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null)
  const [savingQuote, setSavingQuote] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null)

  const currentPassage =
    dailyReading.passages.find((p) => p.id === activePassageId) ?? dailyReading.passages[0]

  useEffect(() => {
    if (!dailyReading.passages.some((p) => p.id === activePassageId)) {
      setActivePassageId(dailyReading.passages[0]?.id ?? 'ot')
    }
  }, [planId, activePassageId, dailyReading.passages])

  useEffect(() => {
    if (!currentPassage) return
    let cancelled = false
    setLoadingPassage(true)
    setErrorCode(null)

    fetchEsvPassage(currentPassage.reference)
      .then((res) => {
        if (!cancelled) {
          setPassageData(res)
          setLoadingPassage(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPassageData(null)
          setErrorCode(err instanceof Error ? err.message : 'UNKNOWN_ERROR')
          setLoadingPassage(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [currentPassage?.reference, reloadTick])

  useEffect(() => {
    setVerseMenu(null)
    setRangeAnchor(null)
    hoveredRef.current = null
    setHoveredVerseHighlight(null)
  }, [currentPassage?.reference])

  useLayoutEffect(() => {
    const highlightedVerse = verseMenu?.verse ?? rangeAnchor
    if (!highlightedVerse) {
      setMenuPos(null)
      return
    }
    hoveredRef.current = null
    setHoveredVerseHighlight(null)
    const removeHighlight = highlightVerseNodes(highlightedVerse.nodes)

    if (verseMenu && verseMenuRef.current) {
      const menuRect = verseMenuRef.current.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const bottomReserved = window.innerWidth < 640 ? 72 : margin

      const marks = passageContainerRef.current?.querySelectorAll('mark.esv-verse-highlight')
      let anchorTop = verseMenu.y - 12
      let anchorBottom = verseMenu.y + 12

      if (marks && marks.length > 0) {
        anchorTop = Infinity
        anchorBottom = -Infinity
        for (const mark of marks) {
          const r = mark.getBoundingClientRect()
          if (r.width === 0 && r.height === 0) continue
          anchorTop = Math.min(anchorTop, r.top)
          anchorBottom = Math.max(anchorBottom, r.bottom)
        }
        if (!Number.isFinite(anchorTop)) {
          anchorTop = verseMenu.y - 12
          anchorBottom = verseMenu.y + 12
        }
      }

      const fitsBelow = anchorBottom + gap + menuRect.height <= window.innerHeight - bottomReserved
      const top = fitsBelow
        ? anchorBottom + gap
        : Math.max(margin, anchorTop - gap - menuRect.height)

      const left = Math.min(
        Math.max(margin, verseMenu.x - menuRect.width / 2),
        window.innerWidth - menuRect.width - margin,
      )

      setMenuPos({ left, top })
    } else {
      setMenuPos(null)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVerseMenu(null)
        setRangeAnchor(null)
      }
    }
    const onScroll = () => {
      if (verseMenu) setVerseMenu(null)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      removeHighlight()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll)
    }
  }, [verseMenu, rangeAnchor])

  const passageHtml = useMemo(
    () =>
      passageData
        ? passageData.passagesHtml
            .join('')
            .replace(/\(\s*(<a[^>]*>ESV<\/a>)\s*\)/gi, 'Scripture · $1')
        : '',
    [passageData],
  )

  useEffect(() => {
    if (!addedFeedback) return
    const timer = window.setTimeout(() => setAddedFeedback(null), 2500)
    return () => window.clearTimeout(timer)
  }, [addedFeedback])

  const clearHoverHighlight = () => {
    if (hoveredRef.current !== null) {
      hoveredRef.current = null
      setHoveredVerseHighlight(null)
    }
  }

  const handlePassageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (verseMenu || !passageContainerRef.current || !passageData) {
      clearHoverHighlight()
      return
    }
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return

    const extracted = extractVerseAtPoint(
      passageContainerRef.current,
      passageData.canonical,
      e.clientX,
      e.clientY,
      e.target,
      { ignoreSelection: true },
    )
    if (!extracted) {
      clearHoverHighlight()
      return
    }
    if (hoveredRef.current !== extracted.reference) {
      hoveredRef.current = extracted.reference
      if (rangeAnchor) {
        const range = extractVerseRange(
          passageContainerRef.current,
          passageData.canonical,
          rangeAnchor,
          extracted,
        )
        setHoveredVerseHighlight(range ? range.nodes : extracted.nodes)
      } else {
        setHoveredVerseHighlight(extracted.nodes)
      }
    }
  }

  const handlePassageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!passageContainerRef.current || !passageData) return
    const extracted = extractVerseAtPoint(
      passageContainerRef.current,
      passageData.canonical,
      e.clientX,
      e.clientY,
      e.target,
    )
    if (!extracted) return
    hapticTap()

    if (rangeAnchor) {
      const range =
        extractVerseRange(
          passageContainerRef.current,
          passageData.canonical,
          rangeAnchor,
          extracted,
        ) ?? extracted
      setRangeAnchor(null)
      setVerseMenu({ verse: range, x: e.clientX, y: e.clientY })
      return
    }

    setVerseMenu({ verse: extracted, x: e.clientX, y: e.clientY })
  }

  const handleStartRangeSelection = () => {
    if (!verseMenu) return
    hapticTap()
    setRangeAnchor(verseMenu.verse)
    setVerseMenu(null)
  }

  const handleAddVerseToReflection = async () => {
    if (!verseMenu || savingQuote) return
    setSavingQuote(true)
    try {
      const quote = `> ${verseMenu.verse.text}\n> — **${verseMenu.verse.reference}** (ESV)`
      const existing = (todayReflection?.body || todayReflection?.title || '').trim()
      const nextBody = existing ? `${existing}\n\n${quote}` : quote
      await saveReflection(todayKey, todayReflection?.title ?? '', nextBody)
      hapticSuccess()
      setAddedFeedback(verseMenu.verse.reference)
      setVerseMenu(null)
    } finally {
      setSavingQuote(false)
    }
  }

  const shiftDay = (delta: number) => {
    hapticTap()
    setSelectedDate((prev) => {
      const next = new Date(prev)
      next.setDate(next.getDate() + delta)
      return next
    })
  }

  const isToday = formatDateKey(selectedDate) === formatDateKey(new Date())
  const formattedDate = selectedDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!apiKeyInput.trim()) return
    await persistEsvApiKey(apiKeyInput.trim(), user?.uid)
    setApiKeyInput('')
    setReloadTick((t) => t + 1)
  }

  const completedCount = dailyReading.passages.filter((p) => completedIds.includes(p.id)).length
  const isCurrentDone = currentPassage ? completedIds.includes(currentPassage.id) : false
  const currentIndex = dailyReading.passages.findIndex((p) => p.id === currentPassage?.id)
  const isLastPassage = currentIndex === dailyReading.passages.length - 1
  const nextSequential =
    currentIndex >= 0 && !isLastPassage ? dailyReading.passages[currentIndex + 1] : null
  const firstRemainingUnread =
    dailyReading.passages.find(
      (p) => p.id !== currentPassage?.id && !completedIds.includes(p.id),
    ) ?? null
  const isLastUnread = !isCurrentDone && firstRemainingUnread === null
  const nextPassage = isLastUnread
    ? null
    : nextSequential && !completedIds.includes(nextSequential.id)
      ? nextSequential
      : firstRemainingUnread ?? nextSequential

  const handleGoToNextPassage = () => {
    hapticSuccess()
    if (currentPassage && !isCurrentDone) {
      void togglePassage(currentPassage.id)
    }
    if (nextPassage) {
      setActivePassageId(nextPassage.id)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <div className="space-y-4">
      {/* Date Navigation */}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" onClick={() => shiftDay(-1)} aria-label="Previous day">
          <ChevronLeft className="h-5 w-5" />
        </Button>

        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm">{formattedDate}</span>
            {!isToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Back to Today
              </button>
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            Day {dailyReading.dayOfYear} of 365 · {completedCount}/{dailyReading.passages.length} read
          </span>
        </div>

        <Button variant="ghost" size="icon" onClick={() => shiftDay(1)} aria-label="Next day">
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Passage Selector Strip */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {dailyReading.passages.map((p) => {
          const isSelected = currentPassage?.id === p.id
          const isDone = completedIds.includes(p.id)
          return (
            <div
              key={p.id}
              onClick={() => {
                hapticTap()
                setActivePassageId(p.id)
              }}
              className={cn(
                'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer',
                isSelected
                  ? 'border-primary bg-primary/5 shadow-xs'
                  : 'bg-card hover:bg-accent/50',
              )}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {p.label}
                </p>
                <p className={cn('truncate text-sm font-medium', isDone && 'line-through opacity-60')}>
                  {p.reference}
                </p>
              </div>
              <div
                onClick={(e) => {
                  e.stopPropagation()
                }}
              >
                <Checkbox
                  checked={isDone}
                  onCheckedChange={() => {
                    hapticTap()
                    void togglePassage(p.id)
                  }}
                  aria-label={`Mark ${p.reference} as read`}
                />
              </div>
            </div>
          )
        })}
      </div>

      {/* Scripture Passage Card */}
      <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
        <CardContent className="px-4 py-5 sm:p-7">
          {loadingPassage ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="mt-3 text-sm">Loading {currentPassage?.reference}…</p>
            </div>
          ) : errorCode === 'ESV_API_KEY_MISSING' || errorCode === 'ESV_API_KEY_INVALID' ? (
            <div className="mx-auto max-w-md space-y-4 py-8 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold">
                  {errorCode === 'ESV_API_KEY_INVALID' ? 'Invalid ESV API Token' : 'ESV API Token Required'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  Passages are loaded from{' '}
                  <a
                    href="https://api.esv.org/account/create-application/"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    api.esv.org
                  </a>
                  . Create a free token and paste it below (or set <code className="text-xs">VITE_ESV_API_KEY</code>).
                </p>
              </div>
              <form onSubmit={handleSaveApiKey} className="flex gap-2">
                <Input
                  type="password"
                  placeholder={getStoredEsvApiKey() ? 'Enter new ESV token…' : 'Paste ESV API token…'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
                <Button type="submit">Save</Button>
              </form>
            </div>
          ) : errorCode ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-destructive">Could not load passage ({errorCode}).</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => setReloadTick((t) => t + 1)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          ) : passageData ? (
            <div>
              <div className="mb-4 flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="font-serif text-xl font-semibold">{passageData.canonical}</h2>
                  <p className="text-xs text-muted-foreground">English Standard Version</p>
                </div>
                {isCurrentDone && (
                  <Badge variant="secondary" className="gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    Read
                  </Badge>
                )}
              </div>

              <div
                ref={passageContainerRef}
                onMouseMove={handlePassageMouseMove}
                onMouseLeave={clearHoverHighlight}
                onClick={handlePassageClick}
                className={cn(
                  'esv-passage',
                  `esv-font-${readingSettings.fontFamily}`,
                  `esv-size-${readingSettings.fontSize}`,
                  `esv-spacing-${readingSettings.lineSpacing}`,
                  !readingSettings.showVerseNumbers && 'esv-hide-verses',
                  readingSettings.redLetters && 'esv-red-letter',
                )}
                dangerouslySetInnerHTML={{
                  __html: passageHtml,
                }}
              />

              <div className="mt-6 flex justify-end border-t pt-4">
                {nextPassage ? (
                  <Button onClick={handleGoToNextPassage}>
                    <span>Next: {nextPassage.reference}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant={isCurrentDone ? 'outline' : 'default'}
                    disabled={isCurrentDone}
                    onClick={() => {
                      if (currentPassage && !isCurrentDone) {
                        hapticSuccess()
                        void togglePassage(currentPassage.id)
                      }
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isCurrentDone ? 'Today’s Reading Complete' : 'Complete Today’s Reading'}
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Verse Context Menu */}
      {verseMenu &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] dark:bg-black/50"
              onClick={() => setVerseMenu(null)}
              aria-hidden="true"
            />
            <div
              ref={verseMenuRef}
              role="menu"
              aria-label={`Actions for ${verseMenu.verse.reference}`}
              className={cn(
                'fixed z-50 w-72 rounded-xl border border-foreground/15 bg-popover p-2 text-popover-foreground shadow-xl ring-1 ring-black/5 dark:border-white/15 dark:ring-white/10',
                !menuPos && 'invisible',
              )}
              style={
                menuPos
                  ? { left: menuPos.left, top: menuPos.top }
                  : { left: 12, top: 12 }
              }
            >
              <div className="mb-1.5 border-b px-2 pb-1.5">
                <p className="text-xs font-semibold text-primary">{verseMenu.verse.reference}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {verseMenu.verse.text}
                </p>
              </div>
              <button
                type="button"
                role="menuitem"
                disabled={savingQuote}
                onClick={() => void handleAddVerseToReflection()}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50 cursor-pointer"
              >
                {savingQuote ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <NotebookPen className="h-4 w-4 shrink-0 text-primary" />
                )}
                <span>Add quote to today’s reflection</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={savingQuote}
                onClick={handleStartRangeSelection}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50 cursor-pointer"
              >
                <TextSelect className="h-4 w-4 shrink-0" />
                <span>Select verse range…</span>
              </button>
            </div>
          </>,
          document.body,
        )}

      {/* Range Selection Prompt */}
      {rangeAnchor &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background shadow-xl ring-1 ring-black/10 dark:ring-white/15 sm:bottom-6"
          >
            <span className="whitespace-nowrap">
              Tap end verse (from <strong className="font-semibold">{rangeAnchor.reference}</strong>)
            </span>
            <button
              type="button"
              onClick={() => setRangeAnchor(null)}
              className="text-background/75 underline underline-offset-2 hover:text-background cursor-pointer"
            >
              Cancel
            </button>
          </div>,
          document.body,
        )}

      {/* Confirmation Toast */}
      {addedFeedback &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-3.5 py-2 text-xs font-medium text-popover-foreground shadow-md sm:bottom-6"
          >
            <Check className="h-3.5 w-3.5 text-primary" />
            <span>Added {addedFeedback} to today’s reflection</span>
          </div>,
          document.body,
        )}
    </div>
  )
}
