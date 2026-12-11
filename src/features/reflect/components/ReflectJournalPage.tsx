import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Loader2, Save, Trash2 } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface ReflectionEntryCardProps {
  existingBody: string
  onSave: (body: string) => Promise<void>
  onDelete: () => Promise<void>
}

function ReflectionEntryCard({ existingBody, onSave, onDelete }: ReflectionEntryCardProps) {
  const [body, setBody] = useState(existingBody)
  const [isEditing, setIsEditing] = useState(!existingBody)
  const [shouldAutoFocus, setShouldAutoFocus] = useState(false)
  const [saving, setSaving] = useState(false)

  const hasChanges = body.trim() !== existingBody.trim()

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    hapticSuccess()
    try {
      await onSave(body)
      setIsEditing(false)
      setShouldAutoFocus(false)
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setBody(existingBody)
    setIsEditing(false)
    setShouldAutoFocus(false)
  }

  const handleDelete = async () => {
    await onDelete()
    setBody('')
    setIsEditing(true)
    setShouldAutoFocus(false)
  }

  if (!isEditing && existingBody) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          hapticTap()
          setShouldAutoFocus(true)
          setIsEditing(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            hapticTap()
            setShouldAutoFocus(true)
            setIsEditing(true)
          }
        }}
        className="-m-2 rounded-lg p-2 transition-colors hover:bg-accent/30 cursor-pointer"
      >
        <MarkdownContent className="font-serif text-base text-foreground/90">
          {existingBody}
        </MarkdownContent>
      </div>
    )
  }

  return (
    <AdaptiveForm
      title={existingBody ? 'Editing Reflection' : 'New Reflection'}
      defaultPortalOpen={shouldAutoFocus}
      onPortalClose={() => {
        if (existingBody) handleCancelEdit()
      }}
      onSubmit={handleSave}
      className="space-y-3"
    >
      {({ isPortal, closePortal }) => (
        <>
          {!isPortal && (
            <span className="block text-xs font-medium text-muted-foreground">
              {existingBody ? 'Editing Reflection' : 'New Reflection'}
            </span>
          )}

          <Textarea
            placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you? (Markdown supported)"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            autoFocus={shouldAutoFocus}
            rows={8}
            className={cn(
              'font-reading',
              isPortal ? 'min-h-0 flex-1 resize-none' : 'min-h-[180px]',
            )}
          />

          <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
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
              {(existingBody || isPortal) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (existingBody) {
                      handleCancelEdit()
                    } else {
                      closePortal()
                    }
                  }}
                >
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
        </>
      )}
    </AdaptiveForm>
  )
}

export function ReflectJournalPage() {
  const search = useSearch({ from: '/reflect' })
  const navigate = useNavigate({ from: '/reflect' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const dateKey = search.date ?? todayKey

  const { currentEntry, recentEntries, loading, saveReflection, deleteReflection } =
    useReflections(dateKey)

  const existingBody = currentEntry ? currentEntry.body || currentEntry.title : ''

  const dateHeading =
    dateKey === yesterdayKey
      ? "Yesterday's Reflection"
      : dateKey === todayKey
        ? "Today's Reflection"
        : dateKey === tomorrowKey
          ? "Tomorrow's Reflection"
          : 'Reflection'

  const prevTarget = recentEntries.find((entry) => entry.dateKey < dateKey)?.dateKey ?? null
  const nextEntryKey =
    [...recentEntries].reverse().find((entry) => entry.dateKey > dateKey)?.dateKey ?? null
  const nextTarget =
    nextEntryKey && nextEntryKey <= todayKey
      ? nextEntryKey
      : dateKey < todayKey
        ? todayKey
        : nextEntryKey

  const setDateSearch = (nextDateKey: string | undefined) => {
    void navigate({
      search: {
        date: nextDateKey && nextDateKey !== todayKey ? nextDateKey : undefined,
      },
    })
  }

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev={prevTarget !== null}
        canGoNext={nextTarget !== null}
        subtitle={formatDisplayDate(parseDateKey(dateKey))}
        onShiftDay={(delta) => {
          const target = delta < 0 ? prevTarget : nextTarget
          if (target) setDateSearch(target)
        }}
      />

      <Card>
        <CardContent className="p-4 sm:p-5">
          {loading ? (
            <LoadingSpinner />
          ) : (
            <ReflectionEntryCard
              key={`${dateKey}:${currentEntry?.updatedAt ?? 'empty'}`}
              existingBody={existingBody}
              onSave={(nextBody) => saveReflection(dateKey, '', nextBody)}
              onDelete={() => deleteReflection(dateKey)}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
