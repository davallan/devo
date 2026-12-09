import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Edit3, Eye, Loader2, Pencil, Save, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { formatDateKey } from '@/data/readingPlan'
import { useReflections } from '@/hooks/useReflections'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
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

  const existingBody = currentEntry ? currentEntry.body || currentEntry.title : ''
  const [body, setBody] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const initial = currentEntry ? currentEntry.body || currentEntry.title : ''
    setBody(initial)
    setIsEditing(!initial)
    setPreviewMode(false)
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
    try {
      await saveReflection(dateKey, '', body)
      hapticSuccess()
      setIsEditing(false)
      setPreviewMode(false)
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setBody(existingBody)
    setIsEditing(false)
    setPreviewMode(false)
  }

  const handleDelete = async () => {
    await deleteReflection(dateKey)
    setBody('')
    setIsEditing(true)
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
          ) : !isEditing && existingBody ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Reflection</span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => {
                      hapticTap()
                      setIsEditing(true)
                      setPreviewMode(false)
                    }}
                    title="Edit"
                    aria-label="Edit reflection"
                  >
                    <Pencil className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              </div>

              <div className="font-serif text-base text-foreground/90 prayer-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{existingBody}</ReactMarkdown>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {existingBody ? 'Editing Reflection' : 'New Reflection'}
                </span>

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
                    Preview
                  </button>
                </div>
              </div>

              {previewMode ? (
                <div className="min-h-[180px] rounded-lg border bg-background p-3 text-sm text-foreground/90 prayer-markdown">
                  {body.trim() ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
                  ) : (
                    <p className="text-muted-foreground italic">Nothing to preview yet…</p>
                  )}
                </div>
              ) : (
                <Textarea
                  placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you? (Markdown supported)"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={8}
                  className="min-h-[180px]"
                />
              )}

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
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {entry.body || entry.title}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
