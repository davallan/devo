import { useState } from 'react'
import { Loader2, Plus, RotateCcw } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CardStack } from '@/components/CardStack'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { PrayerItem } from '@/hooks/usePrayers'
import { hapticSuccess } from '@/lib/haptics'

function formatShortDate(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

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

  const handleCreateFromPrompt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim() && !newBody.trim()) return
    setSavingNew(true)
    hapticSuccess()
    try {
      await onAddPrayer(newTitle, newBody)
      setNewTitle('')
      setNewBody('')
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
            <form
              onSubmit={handleCreateFromPrompt}
              className="flex min-h-0 flex-1 flex-col space-y-4"
            >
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

              <div className="flex min-h-0 flex-1 flex-col">
                <Input
                  placeholder="Title (optional)"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="relative h-auto rounded-b-none border-b-0 py-2.5 font-serif text-xl font-medium focus-visible:z-10"
                />
                <Textarea
                  placeholder="Write your prayer… (Markdown supported: **bold**, *italic*, - lists, > quotes)"
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  className="relative min-h-0 flex-1 resize-none rounded-t-none text-sm leading-relaxed focus-visible:z-10"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingNew || (!newTitle.trim() && !newBody.trim())}
                >
                  {savingNew ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add Prayer
                </Button>
              </div>
            </form>
          )
        }

        const { prayer } = entry
        const formattedDate = formatShortDate(prayer.createdAt)
        return (
          <>
            <div className="flex min-h-0 flex-1 flex-col space-y-4">
              <div className="space-y-1 border-b pb-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                  {prayer.title ? formattedDate : 'Prayer'}
                </p>
                <h3 className="font-serif text-xl font-medium leading-snug text-foreground">
                  {prayer.title || formattedDate}
                </h3>
              </div>

              {prayer.body ? (
                <div className="min-h-0 flex-1 overflow-y-auto pr-1 text-sm leading-relaxed text-muted-foreground prayer-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{prayer.body}</ReactMarkdown>
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  No additional notes.
                </p>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>Swipe card to continue</span>
              <span>
                {index + 1} / {prayers.length}
              </span>
            </div>
          </>
        )
      }}
    />
  )
}
