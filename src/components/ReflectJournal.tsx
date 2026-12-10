import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Save, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { formatDateKey } from '@/data/readingPlan'
import { useReflections } from '@/hooks/useReflections'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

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

  const existingBody = currentEntry ? currentEntry.body || currentEntry.title : ''
  const [body, setBody] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const initial = currentEntry ? currentEntry.body || currentEntry.title : ''
    setBody(initial)
    setIsEditing(!initial)
  }, [dateKey, currentEntry?.updatedAt])

  const shiftDay = (delta: number) => {
    hapticTap()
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

  const hasChanges = body.trim() !== existingBody.trim()

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    hapticSuccess()
    try {
      await saveReflection(dateKey, '', body)
      setIsEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setBody(existingBody)
    setIsEditing(false)
  }

  const handleDelete = async () => {
    await deleteReflection(dateKey)
    setBody('')
    setIsEditing(true)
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
                Back to Today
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
          ) : !isEditing && existingBody ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                hapticTap()
                setIsEditing(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  hapticTap()
                  setIsEditing(true)
                }
              }}
              className="-m-2 rounded-lg p-2 transition-colors hover:bg-accent/30 cursor-pointer"
            >
              <div className="font-serif text-base text-foreground/90 prayer-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{existingBody}</ReactMarkdown>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-3">
              <span className="block text-xs font-medium text-muted-foreground">
                {existingBody ? 'Editing Reflection' : 'New Reflection'}
              </span>

              <Textarea
                placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you? (Markdown supported)"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                className="min-h-[180px] font-reading"
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <div>
                  {existingBody && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={handleDelete}
                      title="Delete entry"
                      aria-label="Delete entry"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {existingBody && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleCancelEdit}>
                      Cancel
                    </Button>
                  )}
                  <Button type="submit" size="sm" disabled={saving || !body.trim() || !hasChanges}>
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Entry
                  </Button>
                </div>
              </div>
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
                <span className="text-xs font-medium text-primary">
                  {formatEntryDate(entry.dateKey)}
                </span>
                {(entry.body || entry.title) && (
                  <div className="mt-1 line-clamp-2 text-xs text-muted-foreground prayer-markdown prayer-markdown-compact">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        a: ({ children }) => <span className="underline">{children}</span>,
                      }}
                    >
                      {entry.body || entry.title}
                    </ReactMarkdown>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
