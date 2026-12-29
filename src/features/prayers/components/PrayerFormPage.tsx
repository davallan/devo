import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { Check, Loader2, Plus } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { CardTextSkeleton } from '@/components/shared/ContentSkeleton'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/contexts/toast-context'
import { PrayerFormFields } from '@/features/prayers/components/PrayerFormFields'
import { usePrayers } from '@/features/prayers/hooks/usePrayers'
import {
  clearNewPrayerDraft,
  readNewPrayerDraft,
  saveNewPrayerDraft,
} from '@/features/prayers/lib/prayerDraft'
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
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titleRef = useRef(title)
  const bodyRef = useRef(body)
  const dirtyRef = useRef(false)
  const deletingRef = useRef(false)
  const mountedRef = useRef(true)
  const editVersionRef = useRef(0)
  const debounceRef = useRef<number | null>(null)
  const onSaveRef = useRef(onSave)

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  // Auto-save edits in edit mode, and persist in-progress drafts locally in create mode.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      if (isEdit && dirtyRef.current && !deletingRef.current && titleRef.current.trim()) {
        dirtyRef.current = false
        void onSaveRef.current(titleRef.current, bodyRef.current).catch((err) => {
          console.error('Failed to flush prayer edits:', err)
        })
      }
    }
  }, [isEdit])

  const persistEditDraft = useCallback(
    async (nextTitle: string, nextBody: string, version: number) => {
      if (!isEdit || !nextTitle.trim() || deletingRef.current) return
      setSaveState('saving')
      setError(null)
      try {
        await onSaveRef.current(nextTitle, nextBody)
        if (!mountedRef.current || editVersionRef.current !== version) return
        dirtyRef.current = false
        setSaveState('saved')
      } catch {
        if (!mountedRef.current || editVersionRef.current !== version) return
        setSaveState('error')
        setError('Could not save prayer. Please try again.')
      }
    },
    [isEdit],
  )

  const scheduleChange = useCallback(
    (nextTitle: string, nextBody: string) => {
      titleRef.current = nextTitle
      bodyRef.current = nextBody

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }

      if (!isEdit) {
        debounceRef.current = window.setTimeout(() => {
          debounceRef.current = null
          if (nextTitle.trim() || nextBody.trim()) {
            saveNewPrayerDraft({ title: nextTitle, body: nextBody })
          } else {
            clearNewPrayerDraft()
          }
        }, 250)
        return
      }

      const version = ++editVersionRef.current
      if (!nextTitle.trim()) {
        dirtyRef.current = false
        setSaveState('idle')
        return
      }

      dirtyRef.current = true
      setSaveState('saving')
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null
        void persistEditDraft(nextTitle, nextBody, version)
      }, 600)
    },
    [isEdit, persistEditDraft],
  )

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle)
    scheduleChange(nextTitle, bodyRef.current)
  }

  const handleBodyChange = (nextBody: string) => {
    setBody(nextBody)
    scheduleChange(titleRef.current, nextBody)
  }

  const flushAndExitEdit = async () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    if (isEdit && dirtyRef.current && !deletingRef.current && titleRef.current.trim()) {
      await persistEditDraft(titleRef.current, bodyRef.current, editVersionRef.current)
      if (dirtyRef.current) return
    }
    onCancel()
  }

  const pageTitle = isEdit ? 'Edit Prayer' : 'New Prayer'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isEdit) {
      hapticTap()
      await flushAndExitEdit()
      return
    }
    if (!title.trim() || saving || deleting) return
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    setError(null)
    setSaving(true)
    try {
      await onSave(title, body)
      clearNewPrayerDraft()
      hapticSuccess()
      showToast({ message: 'Prayer added' })
      onCancel()
    } catch {
      setError('Could not save prayer. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const editStatusIndicator = isEdit ? (
    saveState === 'saving' ? (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        <span>Saving…</span>
      </span>
    ) : saveState === 'saved' ? (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Check className="h-3 w-3 text-primary" aria-hidden="true" />
        <span>Saved</span>
      </span>
    ) : saveState === 'error' ? (
      <span role="alert" className="text-xs text-destructive">
        Save failed
      </span>
    ) : null
  ) : undefined

  return (
    <AdaptiveForm
      title={pageTitle}
      headerActions={editStatusIndicator}
      onBack={() => {
        if (isEdit) {
          void flushAndExitEdit()
        } else {
          onCancel()
        }
      }}
      backLabel={backLabel}
      autoComplete="off"
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-3"
    >
      {({ isMobileLayout }) => (
        <>
          <PrayerFormFields
            title={title}
            body={body}
            onTitleChange={handleTitleChange}
            onBodyChange={handleBodyChange}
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
                  disabled={deleting}
                  ariaLabel="Hold for 3 seconds to delete prayer"
                  onConfirm={async () => {
                    if (debounceRef.current !== null) {
                      window.clearTimeout(debounceRef.current)
                      debounceRef.current = null
                    }
                    dirtyRef.current = false
                    deletingRef.current = true
                    setError(null)
                    setDeleting(true)
                    try {
                      await onDelete()
                      showToast({ message: 'Prayer deleted' })
                      onCancel()
                    } catch {
                      deletingRef.current = false
                      setDeleting(false)
                      setError('Could not delete prayer. Please try again.')
                    }
                  }}
                />
              )}
            </div>

            {isEdit ? (
              <div className="flex items-center gap-2">
                {!title.trim() && (
                  <span className="text-xs text-muted-foreground">Title required to save</span>
                )}
                <Button type="submit" variant="outline" size="sm" disabled={deleting}>
                  Done
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  disabled={saving || deleting}
                  onClick={() => {
                    hapticTap()
                    clearNewPrayerDraft()
                    onCancel()
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="default" disabled={saving || deleting || !title.trim()}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Add Prayer
                </Button>
              </div>
            )}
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
  const [savedDraft] = useState(() => (!isEdit ? readNewPrayerDraft() : null))
  const { returnHref, goBackFromForm } = useFormReturnNavigation('/pray')
  const { prayers, loading, addPrayer, updatePrayer, deletePrayer } = usePrayers()
  const [isDeleting, setIsDeleting] = useState(false)

  const backLabel =
    returnHref && !returnHref.startsWith('/pray') ? 'Back' : 'Back to prayers'
  const goBack = () => goBackFromForm()

  const existingPrayer = isEdit ? prayers.find((p) => p.id === prayerId) : undefined

  if (isEdit && (loading || (isDeleting && !existingPrayer))) {
    return (
      <div className="space-y-4">
        <PageHeader title="Edit Prayer" onBack={goBack} backLabel={backLabel} />
        <CardTextSkeleton label="Loading prayer…" />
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
      key={existingPrayer?.id ?? (isFromVerse && savedDraft ? `new:${savedDraft.title}` : 'new')}
      isEdit={isEdit}
      initialTitle={existingPrayer?.title ?? savedDraft?.title ?? ''}
      initialBody={existingPrayer?.body ?? savedDraft?.body ?? ''}
      autoFocusBody={Boolean(isFromVerse && savedDraft?.body)}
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
