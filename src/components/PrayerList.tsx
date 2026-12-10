import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, GripVertical, Layers, List, Loader2, Plus, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PrayerCardStack } from '@/components/PrayerCardStack'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { usePrayers, type PrayerItem } from '@/hooks/usePrayers'
import type { PrayerViewMode } from '@/hooks/useReadingSettings'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatShortDate(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

/** Textarea that automatically grows and shrinks to fit its text content. */
function AutoGrowTextarea({
  value,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const borderOffset = el.offsetHeight - el.clientHeight
    el.style.height = `${el.scrollHeight + borderOffset}px`
  }, [value])

  return (
    <Textarea
      ref={ref}
      value={value}
      className={cn('resize-none overflow-hidden', className)}
      {...props}
    />
  )
}

interface PrayerListProps {
  onOpenLordsPrayer: () => void
  viewMode: PrayerViewMode
  onChangeViewMode: (mode: PrayerViewMode) => void
}

export function PrayerList({ onOpenLordsPrayer, viewMode, onChangeViewMode }: PrayerListProps) {
  const { prayers, loading, addPrayer, updatePrayer, deletePrayer, reorderPrayers } = usePrayers()
  const [composing, setComposing] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [draftOrder, setDraftOrder] = useState<string[] | null>(null)
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const dragStateRef = useRef<{ id: string; pointerId: number } | null>(null)

  const displayed = draftOrder
    ? draftOrder
        .map((id) => prayers.find((p) => p.id === id))
        .filter((p): p is PrayerItem => Boolean(p))
    : prayers

  const handleDragHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    e.stopPropagation()
    e.preventDefault()
    hapticTap()
    dragStateRef.current = { id, pointerId: e.pointerId }
    setDraggingId(id)
    setDraftOrder(prayers.map((p) => p.id))
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return

    setDraftOrder((prevOrder) => {
      if (!prevOrder) return prevOrder
      const currentIndex = prevOrder.indexOf(state.id)
      if (currentIndex === -1) return prevOrder

      let targetIndex = currentIndex
      for (let i = 0; i < prevOrder.length; i++) {
        if (i === currentIndex) continue
        const el = rowRefs.current.get(prevOrder[i])
        if (!el) continue
        const rect = el.getBoundingClientRect()
        const midpoint = rect.top + rect.height / 2
        if (i < currentIndex && e.clientY < midpoint) {
          targetIndex = i
          break
        }
        if (i > currentIndex && e.clientY > midpoint) {
          targetIndex = i
        }
      }

      if (targetIndex === currentIndex) return prevOrder
      const next = [...prevOrder]
      const [moved] = next.splice(currentIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
  }

  const handleDragHandlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== e.pointerId) return
    dragStateRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    const finalOrder = draftOrder
    setDraggingId(null)
    setDraftOrder(null)

    if (
      finalOrder &&
      finalOrder.some((id, idx) => prayers[idx]?.id !== id)
    ) {
      hapticTap()
      void reorderPrayers(finalOrder)
    }
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() && !body.trim()) return
    setSaving(true)
    hapticSuccess()
    try {
      await addPrayer(title, body)
      setTitle('')
      setBody('')
      setComposing(false)
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (item: PrayerItem) => {
    hapticTap()
    setEditingId(item.id)
    setEditTitle(item.title)
    setEditBody(item.body)
  }

  const handleSaveEdit = async (id: string) => {
    if (!editTitle.trim() && !editBody.trim()) return
    hapticSuccess()
    await updatePrayer(id, editTitle, editBody)
    setEditingId(null)
  }

  return (
    <div className="space-y-4">
      {/* Header + View Toggle + Add Button */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-serif text-xl font-semibold tracking-tight">Prayers</h1>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border bg-muted/50 p-0.5">
            <Button
              type="button"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                hapticTap()
                onChangeViewMode('list')
              }}
              aria-label="List view"
              title="List view"
            >
              <List className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant={viewMode === 'stack' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                hapticTap()
                onChangeViewMode('stack')
                setComposing(false)
              }}
              aria-label="Card stack view"
              title="Card stack view"
            >
              <Layers className="h-3.5 w-3.5" />
            </Button>
          </div>

          {!composing && viewMode === 'list' && (
            <Button
              size="sm"
              onClick={() => {
                hapticTap()
                setComposing(true)
              }}
            >
              <Plus className="h-4 w-4" />
              Add Prayer
            </Button>
          )}
        </div>
      </div>

      {/* New Prayer Composer */}
      {composing && (
        <Card>
          <CardContent className="p-4 sm:p-5">
            <form onSubmit={handleAdd} className="space-y-3">
              <span className="block text-sm font-medium">New Prayer Request</span>

              <div>
                <Input
                  placeholder="Title (optional)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="relative h-auto rounded-b-none border-b-0 py-2 font-serif text-lg font-medium focus-visible:z-10"
                  autoFocus
                />

                <AutoGrowTextarea
                  placeholder="Write your prayer… (Markdown supported: **bold**, *italic*, - lists, > quotes)"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  className="relative rounded-t-none text-sm leading-relaxed focus-visible:z-10"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setComposing(false)
                    setTitle('')
                    setBody('')
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving || (!title.trim() && !body.trim())}>
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Prayer
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Lord's Prayer Guide Prompt */}
      <button
        type="button"
        onClick={() => {
          hapticTap()
          onOpenLordsPrayer()
        }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/50 cursor-pointer"
      >
        <div className="min-w-0">
          <p className="font-serif text-sm font-semibold text-foreground">
            Pray through the Lord’s Prayer
          </p>
          <p className="text-xs text-muted-foreground">
            Use Matthew 6:9–13 as a guided model for your prayer time
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      {/* Prayer List or Card Stack */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : viewMode === 'stack' ? (
        <PrayerCardStack
          prayers={displayed}
          onAddPrayer={addPrayer}
        />
      ) : displayed.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">
              Your prayer list is empty. Tap &ldquo;Add Prayer&rdquo; to write one.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="divide-y divide-border">
            {displayed.map((item) => {
              const isEditing = editingId === item.id
              const isDragging = draggingId === item.id
              const formattedDate = formatShortDate(item.createdAt)
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(item.id, el)
                    else rowRefs.current.delete(item.id)
                  }}
                  className={cn(
                    'px-4 py-3 transition-colors',
                    isDragging && 'relative z-20 bg-accent/60 shadow-sm ring-1 ring-primary/40',
                  )}
                >
                  {isEditing ? (
                    <div className="space-y-2.5 py-1">
                      <span className="block text-xs font-medium text-muted-foreground">Editing Prayer</span>
                      <div>
                        <Input
                          placeholder="Title (optional)"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="relative h-auto rounded-b-none border-b-0 py-2 font-serif text-lg font-medium focus-visible:z-10"
                          autoFocus
                        />
                        <AutoGrowTextarea
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          rows={3}
                          className="relative rounded-t-none text-sm leading-relaxed focus-visible:z-10"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            void deletePrayer(item.id)
                            setEditingId(null)
                          }}
                          title="Delete"
                          aria-label="Delete prayer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>

                        <div className="flex items-center gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleSaveEdit(item.id)}
                            disabled={!editTitle.trim() && !editBody.trim()}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="-mx-4 -my-3 flex items-stretch">
                      {displayed.length > 1 && (
                        <button
                          type="button"
                          onPointerDown={(e) => handleDragHandlePointerDown(e, item.id)}
                          onPointerMove={handleDragHandlePointerMove}
                          onPointerUp={handleDragHandlePointerEnd}
                          onPointerCancel={handleDragHandlePointerEnd}
                          className="flex touch-none items-center pl-2.5 pr-1 text-muted-foreground/60 hover:text-muted-foreground cursor-grab active:cursor-grabbing"
                          aria-label="Drag to reorder prayer"
                          title="Drag to reorder"
                        >
                          <GripVertical className="h-4 w-4" />
                        </button>
                      )}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => startEdit(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            startEdit(item)
                          }
                        }}
                        className={cn(
                          'min-w-0 flex-1 py-4 pr-4 sm:pr-5 transition-colors hover:bg-accent/40 cursor-pointer',
                          displayed.length > 1 ? 'pl-2' : 'px-4 sm:px-5',
                        )}
                      >
                        <div className="min-w-0 space-y-2">
                          <div className="space-y-0.5">
                            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                              {item.title ? formattedDate : 'Prayer'}
                            </p>
                            <p className="font-serif text-lg font-medium leading-snug text-foreground">
                              {item.title || formattedDate}
                            </p>
                          </div>
                          {item.body && (
                            <div className="text-sm leading-relaxed text-muted-foreground prayer-markdown">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.body}</ReactMarkdown>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}
    </div>
  )
}
