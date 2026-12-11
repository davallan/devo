import { useRef, useState } from 'react'
import { Loader2, Plus, RotateCcw } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { CardStack } from '@/components/shared/CardStack'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { StackCardLayout } from '@/components/shared/StackCardLayout'
import { Button } from '@/components/ui/button'
import { PrayerFormFields } from '@/features/prayers/components/PrayerFormFields'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticSuccess } from '@/lib/haptics'

interface PrayerCardStackProps {
  prayers: PrayerItem[]
  onAddPrayer: (title: string, body: string) => Promise<void>
}

type StackEntry =
  | { type: 'prayer'; prayer: PrayerItem }
  | { type: 'prompt' }

export function PrayerCardStack({ prayers, onAddPrayer }: PrayerCardStackProps) {
  const [newTitle, setNewTitle] = useState('')
  const [newBody, setNewBody] = useState('')
  const [savingNew, setSavingNew] = useState(false)
  const closePortalRef = useRef<(() => void) | null>(null)

  const handleCreateFromPrompt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    setSavingNew(true)
    hapticSuccess()
    try {
      await onAddPrayer(newTitle, newBody)
      setNewTitle('')
      setNewBody('')
      closePortalRef.current?.()
    } finally {
      setSavingNew(false)
    }
  }

  const items: StackEntry[] = [
    ...prayers.map((prayer): StackEntry => ({ type: 'prayer', prayer })),
    { type: 'prompt' },
  ]

  return (
    <CardStack
      items={items}
      getKey={(entry) => (entry.type === 'prayer' ? entry.prayer.id : 'add-prayer-prompt')}
      isDraggable={(entry) => entry.type === 'prayer'}
      statusLabel={(idx) =>
        idx >= prayers.length ? 'New Prayer' : `${idx + 1} of ${prayers.length}`
      }
      renderEndAction={({ resetToStart }) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={resetToStart}
          disabled={prayers.length === 0}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Start Over
        </Button>
      )}
      renderCard={(entry, index, { resetToStart }) => {
        if (entry.type === 'prompt') {
          return (
            <AdaptiveForm
              title="New Prayer Request"
              onSubmit={handleCreateFromPrompt}
              className="flex min-h-0 flex-1 flex-col space-y-4"
            >
              {({ isPortal, closePortal }) => {
                closePortalRef.current = closePortal
                return (
                  <>
                    {!isPortal && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium uppercase tracking-wider text-primary">
                            Add Prayer
                          </span>
                          {prayers.length > 0 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-muted-foreground"
                              onClick={resetToStart}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Start over
                            </Button>
                          )}
                        </div>
                        <h3 className="font-serif text-lg font-semibold text-foreground">
                          {prayers.length === 0
                            ? 'Lift up your first prayer'
                            : 'Add another prayer request'}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Write a new prayer to add it to your stack.
                        </p>
                      </div>
                    )}

                    <PrayerFormFields
                      title={newTitle}
                      body={newBody}
                      onTitleChange={setNewTitle}
                      onBodyChange={setNewBody}
                      layout="fillHeight"
                      titleSize="xl"
                    />

                    <div className="flex shrink-0 justify-end gap-2">
                      {isPortal && (
                        <Button type="button" variant="ghost" size="sm" onClick={closePortal}>
                          Cancel
                        </Button>
                      )}
                      <Button
                        type="submit"
                        size="sm"
                        disabled={savingNew || !newTitle.trim()}
                      >
                        {savingNew ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add Prayer
                      </Button>
                    </div>
                  </>
                )
              }}
            </AdaptiveForm>
          )
        }

        const { prayer } = entry
        const formattedDate = formatShortDate(prayer.createdAt)
        return (
          <StackCardLayout
            eyebrow={prayer.title ? formattedDate : 'Prayer'}
            title={prayer.title || formattedDate}
            index={index}
            total={prayers.length}
          >
            {prayer.body ? (
              <MarkdownContent className="text-sm leading-relaxed text-muted-foreground">
                {prayer.body}
              </MarkdownContent>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">No additional notes.</p>
            )}
          </StackCardLayout>
        )
      }}
    />
  )
}
