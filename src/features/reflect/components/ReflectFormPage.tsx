import { useEffect, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Loader2, Save } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { formatReflectionBody, useReflections } from '@/features/reflect/hooks/useReflections'
import { useFormReturnNavigation } from '@/hooks/useFormReturnNavigation'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface ReflectFormContentProps {
  existingBody: string
  subtitle: string
  backLabel?: string
  onSave: (body: string) => Promise<void>
  onDelete: () => Promise<void>
  onCancel: () => void
}

function ReflectFormContent({
  existingBody,
  subtitle,
  backLabel = 'Back to reflection',
  onSave,
  onDelete,
  onCancel,
}: ReflectFormContentProps) {
  const [body, setBody] = useState(existingBody)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [initialHadBody] = useState(() => Boolean(existingBody))
  const [error, setError] = useState<string | null>(null)

  const hasChanges = body.trim() !== existingBody.trim()
  const formTitle = initialHadBody || existingBody ? 'Edit Reflection' : 'New Reflection'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim() || saving || deleting) return
    setError(null)
    setSaving(true)
    try {
      await onSave(body)
      hapticSuccess()
      onCancel()
    } catch {
      setError('Could not save reflection. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdaptiveForm
      title={formTitle}
      subtitle={subtitle}
      onBack={onCancel}
      backLabel={backLabel}
      onSubmit={handleSubmit}
      className="space-y-3"
    >
      {({ isMobileLayout }) => (
        <>
          <MarkdownEditor
            variant="rich"
            value={body}
            onChange={setBody}
            placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you?"
            autoFocus
            fillHeight={isMobileLayout}
            className={cn(isMobileLayout ? 'bg-card' : 'min-h-[220px]')}
          />

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
            <div>
              {(existingBody || deleting) && (
                <HoldToDeleteButton
                  disabled={saving || deleting}
                  ariaLabel="Hold for 3 seconds to delete reflection"
                  onConfirm={async () => {
                    setError(null)
                    setDeleting(true)
                    try {
                      await onDelete()
                      onCancel()
                    } catch {
                      setDeleting(false)
                      setError('Could not delete reflection. Please try again.')
                    }
                  }}
                />
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving || deleting}
                onClick={() => {
                  hapticTap()
                  onCancel()
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving || deleting || !body.trim() || !hasChanges}
              >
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

export function ReflectFormPage() {
  const search = useSearch({ from: '/reflect/edit' })
  const todayKey = useTodayDateKey()
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const { activeDateKey, setActiveDateKey } = useActiveDate()
  const [lockedDateKey, setLockedDateKey] = useState(() => search.date ?? activeDateKey)
  const [prevSearchDate, setPrevSearchDate] = useState(search.date)
  if (prevSearchDate !== search.date) {
    setPrevSearchDate(search.date)
    if (search.date) {
      setLockedDateKey(search.date)
    }
  }
  const dateKey = lockedDateKey > tomorrowKey ? tomorrowKey : lockedDateKey
  const fallbackReflectHref = dateKey === todayKey ? '/reflect' : `/reflect?date=${dateKey}`
  const { returnHref, goBackFromForm } = useFormReturnNavigation(fallbackReflectHref)

  useEffect(() => {
    if (search.date) {
      setActiveDateKey(search.date > tomorrowKey ? tomorrowKey : search.date)
    }
  }, [search.date, tomorrowKey, setActiveDateKey])

  const { currentEntry, loading, syncError, saveReflection, deleteReflection } =
    useReflections(dateKey)
  const existingBody = formatReflectionBody(currentEntry)
  const subtitle = formatDisplayDate(parseDateKey(dateKey))
  const backLabel =
    returnHref && !returnHref.startsWith('/reflect') ? 'Back' : 'Back to reflection'

  const goBack = () => {
    setActiveDateKey(dateKey)
    goBackFromForm(fallbackReflectHref)
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Reflection"
          subtitle={subtitle}
          onBack={goBack}
          backLabel={backLabel}
        />
        <LoadingSpinner />
      </div>
    )
  }

  if (syncError) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Reflection"
          subtitle={subtitle}
          onBack={goBack}
          backLabel={backLabel}
        />
        <p role="alert" className="text-sm text-destructive">
          {syncError}
        </p>
      </div>
    )
  }

  return (
    <ReflectFormContent
      key={dateKey}
      existingBody={existingBody}
      subtitle={subtitle}
      backLabel={backLabel}
      onSave={(nextBody) => saveReflection(dateKey, '', nextBody)}
      onDelete={() => deleteReflection(dateKey)}
      onCancel={goBack}
    />
  )
}
