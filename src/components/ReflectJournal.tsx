import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Edit3, Eye, Loader2, Save, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatDateKey } from '@/data/readingPlan'
import { useReflections } from '@/hooks/useReflections'
import { cn } from '@/lib/utils'

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function formatEntryDate(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function ReflectJournal() {
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date())
  const dateKey = formatDateKey(selectedDate)
  const { currentEntry, recentEntries, loading, saveReflection, deleteReflection } =
    useReflections(dateKey)

  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [previewMode, setPreviewMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedFeedback, setSavedFeedback] = useState(false)

  useEffect(() => {
    setTitle(currentEntry?.title ?? '')
    setBody(currentEntry?.body ?? '')
    setPreviewMode(Boolean(currentEntry?.body))
    setSavedFeedback(false)
  }, [dateKey, currentEntry?.updatedAt])

  const shiftDay = (delta: number) => {
    setSelectedDate((prev) => {
      const next = new Date(prev)
      next.setDate(next.getDate() + delta)
      return next
    })
  }

  const isToday = dateKey === formatDateKey(new Date())
  const formattedDate = selectedDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

  const hasChanges =
    title.trim() !== (currentEntry?.title ?? '').trim() ||
    body.trim() !== (currentEntry?.body ?? '').trim()

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await saveReflection(dateKey, title, body)
      setSavedFeedback(true)
      setTimeout(() => setSavedFeedback(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    await deleteReflection(dateKey)
    setTitle('')
    setBody('')
    setPreviewMode(false)
  }

  const pastEntries = recentEntries.filter((entry) => entry.dateKey !== dateKey)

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
          <span className="text-xs text-muted-foreground">Daily Reflection</span>
        </div>

        <Button variant="ghost" size="icon" onClick={() => shiftDay(1)} aria-label="Next day">
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Journal Entry Card */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {currentEntry ? 'Saved entry' : 'New entry'}
                </span>

                <div className="flex items-center gap-2">
                  {currentEntry && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 hover:text-destructive"
                      onClick={handleDelete}
                      title="Delete entry"
                      aria-label="Delete entry"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <div className="flex items-center gap-1 rounded-md bg-muted p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode(false)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer',
                        !previewMode
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground',
                      )}
                    >
                      <Edit3 className="h-3 w-3" />
                      Write
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode(true)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer',
                        previewMode
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground',
                      )}
                    >
                      <Eye className="h-3 w-3" />
                      Read
                    </button>
                  </div>
                </div>
              </div>

              {previewMode ? (
                <div className="space-y-2 pt-1">
                  {title.trim() && (
                    <h3 className="font-serif text-lg font-semibold leading-snug">{title}</h3>
                  )}
                  <div className="min-h-[160px] text-sm text-foreground/90 prayer-markdown">
                    {body.trim() ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
                    ) : (
                      <p className="text-muted-foreground italic">
                        No reflection written for this day yet. Switch to Write to begin.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <Input
                    placeholder="Title or passage focus (optional)"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <Textarea
                    placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you? (Markdown supported)"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={8}
                    className="min-h-[180px]"
                  />
                </>
              )}

              {!previewMode && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground">
                    {savedFeedback ? 'Saved' : hasChanges ? 'Unsaved changes' : ''}
                  </span>
                  <Button type="submit" size="sm" disabled={saving || !hasChanges}>
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Entry
                  </Button>
                </div>
              )}
            </form>
          )}
        </CardContent>
      </Card>

      {/* Past Reflections */}
      {pastEntries.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Recent Entries
          </h3>
          <div className="space-y-2">
            {pastEntries.slice(0, 10).map((entry) => (
              <button
                key={entry.dateKey}
                type="button"
                onClick={() => setSelectedDate(parseDateKey(entry.dateKey))}
                className="w-full rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-primary">
                    {formatEntryDate(entry.dateKey)}
                  </span>
                </div>
                {entry.title && (
                  <p className="mt-0.5 truncate text-sm font-medium">{entry.title}</p>
                )}
                {entry.body && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{entry.body}</p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
