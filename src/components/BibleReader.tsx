import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, KeyRound, Loader2, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { formatDateKey, getDailyReading, READING_PLANS } from '@/data/readingPlan'
import { useReadingProgress } from '@/hooks/useReadingProgress'
import type { ReadingSettings } from '@/hooks/useReadingSettings'
import { fetchEsvPassage, getStoredEsvApiKey, setStoredEsvApiKey, type EsvPassageResult } from '@/lib/esv'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface BibleReaderProps {
  readingSettings: ReadingSettings
}

export function BibleReader({ readingSettings }: BibleReaderProps) {
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date())
  const dateKey = formatDateKey(selectedDate)
  const { completedIds, togglePassage, planId } = useReadingProgress(dateKey)
  const dailyReading = getDailyReading(selectedDate, planId)
  const activePlan = READING_PLANS.find((p) => p.id === planId) ?? READING_PLANS[0]

  const [activePassageId, setActivePassageId] = useState<string>(dailyReading.passages[0]?.id ?? 'ot')
  const [passageData, setPassageData] = useState<EsvPassageResult | null>(null)
  const [loadingPassage, setLoadingPassage] = useState(false)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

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

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault()
    if (!apiKeyInput.trim()) return
    setStoredEsvApiKey(apiKeyInput.trim())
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
                Today
              </button>
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            {activePlan.name} · Day {dailyReading.dayOfYear} of 365 · {completedCount}/{dailyReading.passages.length} read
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
                className={cn(
                  'esv-passage',
                  `esv-size-${readingSettings.fontSize}`,
                  `esv-spacing-${readingSettings.lineSpacing}`,
                  !readingSettings.showVerseNumbers && 'esv-hide-verses',
                  readingSettings.redLetters && 'esv-red-letter',
                )}
                dangerouslySetInnerHTML={{
                  __html: passageData.passagesHtml
                    .join('')
                    .replace(/\(\s*(<a[^>]*>ESV<\/a>)\s*\)/gi, 'Scripture · $1'),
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
    </div>
  )
}
