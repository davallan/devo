import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Check, Loader2 } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { CardTextSkeleton } from '@/components/shared/ContentSkeleton'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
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
import { hapticTap } from '@/lib/haptics'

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
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [deleting, setDeleting] = useState(false)
  const [hasSavedEntry, setHasSavedEntry] = useState(hasExistingEntry)
  const [initialHadEntry] = useState(hasExistingEntry)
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

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      if (dirtyRef.current && !deletingRef.current && bodyRef.current.trim()) {
        dirtyRef.current = false
        const resolved = titleRef.current.trim() || defaultTitle
        void onSaveRef.current(resolved, bodyRef.current).catch((err) => {
          console.error('Failed to flush reflection:', err)
        })
      }
    }
  }, [defaultTitle])

  const persistDraft = useCallback(
    async (nextTitle: string, nextBody: string, version: number) => {
      if (!nextBody.trim() || deletingRef.current) return
      const resolved = nextTitle.trim() || defaultTitle
      setSaveState('saving')
      setError(null)
      try {
        await onSaveRef.current(resolved, nextBody)
        if (!mountedRef.current || editVersionRef.current !== version) return
        dirtyRef.current = false
        setHasSavedEntry(true)
        setSaveState('saved')
      } catch {
        if (!mountedRef.current || editVersionRef.current !== version) return
        setSaveState('error')
        setError('Could not save reflection. Please try again.')
      }
    },
    [defaultTitle],
  )

  const scheduleAutoSave = useCallback(
    (nextTitle: string, nextBody: string) => {
      const version = ++editVersionRef.current
      titleRef.current = nextTitle
      bodyRef.current = nextBody

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }

      if (!nextBody.trim()) {
        dirtyRef.current = false
        setSaveState('idle')
        return
      }

      dirtyRef.current = true
      setSaveState('saving')
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null
        void persistDraft(nextTitle, nextBody, version)
      }, 600)
    },
    [persistDraft],
  )

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle)
    scheduleAutoSave(nextTitle, bodyRef.current)
  }

  const handleBodyChange = (nextBody: string) => {
    setBody(nextBody)
    scheduleAutoSave(titleRef.current, nextBody)
  }

  const flushAndExit = async () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    if (dirtyRef.current && !deletingRef.current && bodyRef.current.trim()) {
      const version = editVersionRef.current
      await persistDraft(titleRef.current, bodyRef.current, version)
      if (dirtyRef.current) return
    }
    onCancel()
  }

  const formTitle = initialHadEntry || hasExistingEntry ? 'Edit Reflection' : 'New Reflection'

  const statusIndicator =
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

  return (
    <AdaptiveForm
      title={formTitle}
      subtitle={subtitle}
      headerActions={statusIndicator}
      onBack={() => void flushAndExit()}
      backLabel={backLabel}
      onSubmit={(e) => {
        e.preventDefault()
        hapticTap()
        void flushAndExit()
      }}
      className="space-y-3"
    >
      {({ isMobileLayout }) => (
        <>
          <TitledMarkdownFields
            title={title}
            body={body}
            onTitleChange={handleTitleChange}
            onBodyChange={handleBodyChange}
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
              {(hasSavedEntry || deleting) && (
                <HoldToDeleteButton
                  disabled={deleting}
                  ariaLabel="Hold for 3 seconds to delete reflection"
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
                      showToast({ message: 'Reflection deleted' })
                      onCancel()
                    } catch {
                      deletingRef.current = false
                      setDeleting(false)
                      setError('Could not delete reflection. Please try again.')
                    }
                  }}
                />
              )}
            </div>
            <div className="flex items-center gap-2">
              {!body.trim() && hasSavedEntry && (
                <span className="text-xs text-muted-foreground">
                  Add text to save changes
                </span>
              )}
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={deleting}
              >
                Done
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
        <CardTextSkeleton label="Loading reflection…" />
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
