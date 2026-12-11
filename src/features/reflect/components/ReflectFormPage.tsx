import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Loader2, Save } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { HoldToDeleteButton } from '@/components/shared/HoldToDeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface ReflectFormContentProps {
  existingBody: string
  subtitle: string
  onSave: (body: string) => Promise<void>
  onDelete: () => Promise<void>
  onCancel: () => void
}

function ReflectFormContent({
  existingBody,
  subtitle,
  onSave,
  onDelete,
  onCancel,
}: ReflectFormContentProps) {
  const [body, setBody] = useState(existingBody)
  const [saving, setSaving] = useState(false)

  const hasChanges = body.trim() !== existingBody.trim()
  const formTitle = existingBody ? 'Edit Reflection' : 'New Reflection'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim() || saving) return
    setSaving(true)
    hapticSuccess()
    try {
      await onSave(body)
      onCancel()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <AdaptiveForm
          title={formTitle}
          subtitle={subtitle}
          defaultPortalOpen
          onPortalClose={onCancel}
          onSubmit={handleSubmit}
          className="space-y-3"
        >
          {({ isPortal }) => (
            <>
              <Textarea
                placeholder="What stood out in today's reading? What are you grateful for or sensing God teaching you? (Markdown supported)"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                autoFocus
                rows={8}
                className={cn(
                  'font-reading',
                  isPortal ? 'min-h-0 flex-1 resize-none' : 'min-h-[180px]',
                )}
              />

              <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
                <div>
                  {existingBody && (
                    <HoldToDeleteButton
                      disabled={saving}
                      ariaLabel="Hold for 3 seconds to delete reflection"
                      onConfirm={async () => {
                        await onDelete()
                        onCancel()
                      }}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      onCancel()
                    }}
                  >
                    Cancel
                  </Button>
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
      </CardContent>
    </Card>
  )
}

export function ReflectFormPage() {
  const search = useSearch({ from: '/reflect/edit' })
  const navigate = useNavigate()
  const todayKey = useTodayDateKey()
  const dateKey = search.date ?? todayKey

  const { currentEntry, loading, saveReflection, deleteReflection } = useReflections(dateKey)
  const existingBody = currentEntry ? currentEntry.body || currentEntry.title : ''

  const goBack = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    void navigate({
      to: '/reflect',
      search: { date: dateKey === todayKey ? undefined : dateKey },
    })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={existingBody ? 'Edit Reflection' : 'New Reflection'}
        subtitle={formatDisplayDate(parseDateKey(dateKey))}
        onBack={goBack}
        backLabel="Back to reflection"
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <ReflectFormContent
          key={`${dateKey}:${currentEntry?.updatedAt ?? 'empty'}`}
          existingBody={existingBody}
          subtitle={formatDisplayDate(parseDateKey(dateKey))}
          onSave={(nextBody) => saveReflection(dateKey, '', nextBody)}
          onDelete={() => deleteReflection(dateKey)}
          onCancel={goBack}
        />
      )}
    </div>
  )
}
