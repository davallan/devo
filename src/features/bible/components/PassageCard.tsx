import type React from 'react'
import { useMemo } from 'react'
import { ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react'
import { EsvApiKeyForm } from '@/components/shared/EsvApiKeyForm'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { ReadingSettings } from '@/contexts/preferences-context'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import type { EsvPassageResult } from '@/features/bible/lib/esvApi'
import { cn } from '@/lib/utils'

interface PassageCardProps {
  currentPassage: DailyReading['passages'][number] | undefined
  passageData: EsvPassageResult | null
  loading: boolean
  errorCode: string | null
  isCurrentDone: boolean
  nextPassage: DailyReading['passages'][number] | null
  readingSettings: ReadingSettings
  passageContainerRef: React.RefObject<HTMLDivElement | null>
  onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void
  onMouseLeave: () => void
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
  onApiKeySaved: () => void
  onRetry: () => void
  onNextPassage: () => void
  onCompleteToday: () => void
}

export function PassageCard({
  currentPassage,
  passageData,
  loading,
  errorCode,
  isCurrentDone,
  nextPassage,
  readingSettings,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onApiKeySaved,
  onRetry,
  onNextPassage,
  onCompleteToday,
}: PassageCardProps) {
  const passageHtml = useMemo(
    () =>
      passageData
        ? passageData.passagesHtml
            .join('')
            .replace(/\(\s*(<a[^>]*>ESV<\/a>)\s*\)/gi, 'Scripture · $1')
        : '',
    [passageData],
  )

  return (
    <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
      <CardContent className="px-4 py-5 sm:p-7">
        {loading ? (
          <LoadingSpinner
            label={`Loading ${currentPassage?.reference ?? 'passage'}…`}
            className="py-16"
          />
        ) : errorCode === 'ESV_API_KEY_MISSING' || errorCode === 'ESV_API_KEY_INVALID' ? (
          <EsvApiKeyForm
            variant="empty-state"
            isInvalid={errorCode === 'ESV_API_KEY_INVALID'}
            onSaved={onApiKeySaved}
          />
        ) : errorCode ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-destructive">Could not load passage ({errorCode}).</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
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
              onMouseMove={onMouseMove}
              onMouseLeave={onMouseLeave}
              onClick={onClick}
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
                <Button onClick={onNextPassage}>
                  <span>Next: {nextPassage.reference}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  variant={isCurrentDone ? 'outline' : 'default'}
                  disabled={isCurrentDone}
                  onClick={onCompleteToday}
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
  )
}
