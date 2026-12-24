import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowUpDown, NotebookPen, Search, X } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  formatDefaultReflectionTitle,
  useReflections,
} from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, formatShortDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

type SortOrder = 'newest' | 'oldest'

function ReflectionPreviewBody({ body }: { body: string }) {
  const [previewEl, setPreviewEl] = useState<HTMLDivElement | null>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)

  useEffect(() => {
    if (!previewEl) return
    const measure = () => {
      setIsOverflowing(previewEl.scrollHeight - previewEl.clientHeight > 2)
    }
    const rafId = window.requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(previewEl)
    return () => {
      window.cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [previewEl, body])

  const fadeMask = isOverflowing
    ? 'linear-gradient(to bottom, black calc(100% - 2rem), transparent 100%)'
    : undefined

  return (
    <div
      ref={setPreviewEl}
      style={
        fadeMask
          ? {
              maskImage: fadeMask,
              WebkitMaskImage: fadeMask,
            }
          : undefined
      }
      className="max-h-24 overflow-hidden"
    >
      <MarkdownContent disableLinks>{body}</MarkdownContent>
    </div>
  )
}

export function ReflectArchivePage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const todayKey = useTodayDateKey()
  const { recentEntries, loading, syncError } = useReflections(todayKey)

  const [searchQuery, setSearchQuery] = useState('')
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest')

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/reflect' })
    }
  }

  const filteredEntries = useMemo(() => {
    const lower = searchQuery.trim().toLowerCase()
    const filtered = recentEntries.filter((entry) => {
      if (!lower) return true
      const displayDate = formatDisplayDate(parseDateKey(entry.dateKey)).toLowerCase()
      const defaultTitle = formatDefaultReflectionTitle(entry.dateKey).toLowerCase()
      return (
        entry.title.toLowerCase().includes(lower) ||
        defaultTitle.includes(lower) ||
        entry.body.toLowerCase().includes(lower) ||
        entry.dateKey.includes(lower) ||
        displayDate.includes(lower)
      )
    })

    if (sortOrder === 'oldest') {
      return [...filtered].sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    }
    return [...filtered].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  }, [recentEntries, searchQuery, sortOrder])

  const subtitle =
    recentEntries.length === 0
      ? 'Past daily reflections'
      : `${recentEntries.length} ${recentEntries.length === 1 ? 'reflection' : 'reflections'} saved`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reflections"
        subtitle={subtitle}
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : 'Back to reflection'}
        actions={
          recentEntries.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
              }}
              aria-label={
                sortOrder === 'newest'
                  ? 'Sorted newest first. Switch to oldest first'
                  : 'Sorted oldest first. Switch to newest first'
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortOrder === 'newest' ? 'Newest' : 'Oldest'}</span>
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <LoadingSpinner label="Loading reflections…" className="py-12" />
      ) : syncError ? (
        <p role="alert" className="text-sm text-destructive">
          {syncError}
        </p>
      ) : recentEntries.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <NotebookPen className="h-6 w-6 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No reflections yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Your daily reflections will appear here for easy browsing and searching.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" onClick={() => hapticTap()}>
              <Link to="/reflect/edit" search={{ date: todayKey }}>
                Write Reflection
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reflections by title, text, or date…"
              aria-label="Search past reflections"
              className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  hapticTap()
                  setSearchQuery('')
                }}
                className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {filteredEntries.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="text-sm text-muted-foreground">No matching reflections found.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {searchQuery.trim() && (
                <div className="px-0.5 text-xs text-muted-foreground tabular-nums">
                  {filteredEntries.length.toLocaleString()}{' '}
                  {filteredEntries.length === 1 ? 'reflection' : 'reflections'}
                </div>
              )}

              <Card>
                <div className="divide-y divide-border">
                  {filteredEntries.map((entry) => {
                    const defaultTitle = formatDefaultReflectionTitle(entry.dateKey)
                    const title = entry.title.trim() || defaultTitle
                    const dateLabel = formatShortDate(parseDateKey(entry.dateKey).getTime())
                    return (
                      <Link
                        key={entry.dateKey}
                        to="/reflect"
                        search={{
                          date: entry.dateKey !== todayKey ? entry.dateKey : undefined,
                        }}
                        onClick={() => hapticTap()}
                        className="block space-y-1 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40 sm:px-5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="truncate font-serif text-sm font-semibold text-primary">
                            {title}
                          </h2>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {dateLabel}
                          </span>
                        </div>
                        {entry.body.trim() && <ReflectionPreviewBody body={entry.body} />}
                      </Link>
                    )
                  })}
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  )
}
