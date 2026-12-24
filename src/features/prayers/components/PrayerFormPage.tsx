import { useEffect, useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { Loader2, Plus, Save } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/contexts/toast-context'
import { PrayerFormFields } from '@/features/prayers/components/PrayerFormFields'
import { usePrayers } from '@/features/prayers/hooks/usePrayers'
import { clearNewPrayerDraft, readNewPrayerDraft } from '@/features/prayers/lib/prayerDraft'
import { useFormReturnNavigation } from '@/hooks/useFormReturnNavigation'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

interface PrayerFormContentProps {
  isEdit: boolean
  initialTitle: string
  initialBody: string
  autoFocusBody?: boolean
  backLabel?: string
  onSave: (title: string, body: string) => Promise<void>
  onDelete?: () => Promise<void>
  onCancel: () => void
}

function PrayerFormContent({
  isEdit,
  initialTitle,
  initialBody,
  autoFocusBody = false,
  backLabel = 'Back to prayers',
  onSave,
  onDelete,
  onCancel,
}: PrayerFormContentProps) {
  const { showToast } = useToast()
  const [title, setTitle] = useState(initialTitle)
  const [body, setBody] = useState(initialBody)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pageTitle = isEdit ? 'Edit Prayer' : 'New Prayer'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || saving || deleting) return
    setError(null)
    setSaving(true)
    try {
      await onSave(title, body)
      hapticSuccess()
      showToast({ message: isEdit ? 'Prayer saved' : 'Prayer added' })
      onCancel()
    } catch {
      setError('Could not save prayer. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdaptiveForm
      title={pageTitle}
      onBack={onCancel}
      backLabel={backLabel}
      autoComplete="off"
      onSubmit={handleSubmit}
      className="space-y-3"
    >
      {({ isMobileLayout }) => (
        <>
          <PrayerFormFields
            title={title}
            body={body}
            onTitleChange={setTitle}
            onBodyChange={setBody}
            autoFocusTitle={!autoFocusBody}
            autoFocusBody={autoFocusBody}
            layout={isMobileLayout ? 'fillHeight' : 'autoGrow'}
          />

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
            <div>
              {isEdit && onDelete && (
                <HoldToDeleteButton
                  disabled={saving}
                  ariaLabel="Hold for 3 seconds to delete prayer"
                  onConfirm={async () => {
                    setError(null)
                    setDeleting(true)
                    try {
                      await onDelete()
                      showToast({ message: 'Prayer deleted' })
                      onCancel()
                    } catch {
                      setDeleting(false)
                      setError('Could not delete prayer. Please try again.')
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
              <Button type="submit" size="sm" disabled={saving || deleting || !title.trim()}>
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isEdit ? (
                  <Save className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {isEdit ? 'Save' : 'Save Prayer'}
              </Button>
            </div>
          </div>
        </>
      )}
    </AdaptiveForm>
  )
}

export function PrayerFormPage() {
  const { prayerId } = useParams({ strict: false })
  const search = useSearch({ strict: false }) as { from?: 'verse' }
  const isEdit = Boolean(prayerId)
  const isFromVerse = !isEdit && search.from === 'verse'
  const [verseDraft] = useState(() => (isFromVerse ? readNewPrayerDraft() : null))
  const { returnHref, goBackFromForm } = useFormReturnNavigation('/pray')
  const { prayers, loading, addPrayer, updatePrayer, deletePrayer } = usePrayers()
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    if (!isFromVerse) return
    const timer = window.setTimeout(() => {
      clearNewPrayerDraft()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [isFromVerse])

  const backLabel =
    returnHref && !returnHref.startsWith('/pray') ? 'Back' : 'Back to prayers'
  const goBack = () => goBackFromForm()

  const existingPrayer = isEdit ? prayers.find((p) => p.id === prayerId) : undefined

  if (isEdit && (loading || (isDeleting && !existingPrayer))) {
    return (
      <div className="space-y-4">
        <PageHeader title="Edit Prayer" onBack={goBack} backLabel={backLabel} />
        <LoadingSpinner />
      </div>
    )
  }

  if (isEdit && !existingPrayer) {
    return (
      <div className="space-y-4">
        <PageHeader title="Edit Prayer" onBack={goBack} backLabel={backLabel} />
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">This prayer could not be found.</p>
            <Button variant="outline" size="sm" onClick={goBack}>
              Back to Prayers
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <PrayerFormContent
      key={existingPrayer?.id ?? (verseDraft ? `new:${verseDraft.title}` : 'new')}
      isEdit={isEdit}
      initialTitle={existingPrayer?.title ?? verseDraft?.title ?? ''}
      initialBody={existingPrayer?.body ?? verseDraft?.body ?? ''}
      autoFocusBody={Boolean(verseDraft?.body)}
      backLabel={backLabel}
      onSave={async (title, body) => {
        if (isEdit && existingPrayer) {
          await updatePrayer(existingPrayer.id, title, body)
        } else {
          await addPrayer(title, body)
        }
      }}
      onDelete={
        isEdit && existingPrayer
          ? async () => {
              setIsDeleting(true)
              try {
                await deletePrayer(existingPrayer.id)
              } catch (err) {
                setIsDeleting(false)
                throw err
              }
            }
          : undefined
      }
      onCancel={goBack}
    />
  )
}
