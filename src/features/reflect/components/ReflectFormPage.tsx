import { useEffect, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Loader2, Save } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { TitledMarkdownFields } from '@/components/shared/TitledMarkdownFields'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { useToast } from '@/contexts/toast-context'
import {
  formatDefaultReflectionTitle,
  useReflections,
} from '@/features/reflect/hooks/useReflections'
import { useFormReturnNavigation } from '@/hooks/useFormReturnNavigation'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

interface ReflectFormContentProps {
  defaultTitle: string
  existingTitle: string
  existingBody: string
  hasExistingEntry: boolean
  subtitle: string
  backLabel?: string
  onSave: (title: string, body: string) => Promise<void>
  onDelete: () => Promise<void>
  onCancel: () => void
}

function ReflectFormContent({
  defaultTitle,
  existingTitle,
  existingBody,
  hasExistingEntry,
  subtitle,
  backLabel = 'Back to reflection',
  onSave,
  onDelete,
  onCancel,
}: ReflectFormContentProps) {
  const { showToast } = useToast()
  const initialTitle = existingTitle || defaultTitle
  const [title, setTitle] = useState(initialTitle)
  const [body, setBody] = useState(existingBody)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [initialHadEntry] = useState(hasExistingEntry)
  const [error, setError] = useState<string | null>(null)

  const resolvedTitle = title.trim() || defaultTitle
  const hasChanges =
    resolvedTitle !== initialTitle.trim() || body.trim() !== existingBody.trim()
  const formTitle = initialHadEntry || hasExistingEntry ? 'Edit Reflection' : 'New Reflection'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim() || saving || deleting) return
    setError(null)
    setSaving(true)
    try {
      await onSave(resolvedTitle, body)
      hapticSuccess()
      showToast({ message: 'Reflection saved' })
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
          <TitledMarkdownFields
            title={title}
            body={body}
            onTitleChange={setTitle}
            onBodyChange={setBody}
            titleName="reflection-subject"
            titleAriaLabel="Reflection title"
            titlePlaceholder={defaultTitle}
            bodyPlaceholder="What stood out in today's reading? What are you grateful for or sensing God teaching you?"
            autoFocusBody
            layout={isMobileLayout ? 'fillHeight' : 'autoGrow'}
            minBodyHeightClassName="min-h-[220px]"
          />

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
            <div>
              {(hasExistingEntry || deleting) && (
                <HoldToDeleteButton
                  disabled={saving || deleting}
                  ariaLabel="Hold for 3 seconds to delete reflection"
                  onConfirm={async () => {
                    setError(null)
                    setDeleting(true)
                    try {
                      await onDelete()
                      showToast({ message: 'Reflection deleted' })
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
  const defaultTitle = formatDefaultReflectionTitle(dateKey)
  const existingTitle = currentEntry?.title.trim() ?? ''
  const existingBody = currentEntry?.body.trim() ?? ''
  const hasExistingEntry = Boolean(existingTitle || existingBody)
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
      defaultTitle={defaultTitle}
      existingTitle={existingTitle}
      existingBody={existingBody}
      hasExistingEntry={hasExistingEntry}
      subtitle={subtitle}
      backLabel={backLabel}
      onSave={(nextTitle, nextBody) => saveReflection(dateKey, nextTitle, nextBody)}
      onDelete={() => deleteReflection(dateKey)}
      onCancel={goBack}
    />
  )
}
