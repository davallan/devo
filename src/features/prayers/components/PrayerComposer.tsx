import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PrayerFormFields } from '@/features/prayers/components/PrayerFormFields'
import { hapticSuccess } from '@/lib/haptics'

interface PrayerComposerProps {
  onSave: (title: string, body: string) => Promise<void>
  onCancel: () => void
}

export function PrayerComposer({ onSave, onCancel }: PrayerComposerProps) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    hapticSuccess()
    try {
      await onSave(title, body)
      setTitle('')
      setBody('')
      onCancel()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <AdaptiveForm
          title="New Prayer Request"
          defaultPortalOpen
          onPortalClose={onCancel}
          onSubmit={handleSubmit}
          className="space-y-3"
        >
          {({ isPortal }) => (
            <>
              {!isPortal && <span className="block text-sm font-medium">New Prayer Request</span>}

              <PrayerFormFields
                title={title}
                body={body}
                onTitleChange={setTitle}
                onBodyChange={setBody}
                autoFocusTitle
                layout={isPortal ? 'fillHeight' : 'autoGrow'}
                rows={4}
              />

              <div className="flex shrink-0 items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setTitle('')
                    setBody('')
                    onCancel()
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving || !title.trim()}>
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Prayer
                </Button>
              </div>
            </>
          )}
        </AdaptiveForm>
      </CardContent>
    </Card>
  )
}
