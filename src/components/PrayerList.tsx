import { useState } from 'react'
import { Archive, ArchiveRestore, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { usePrayers, type PrayerItem } from '@/hooks/usePrayers'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatShortDate(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

interface PrayerListProps {
  onOpenLordsPrayer: () => void
}

export function PrayerList({ onOpenLordsPrayer }: PrayerListProps) {
  const { prayers, loading, addPrayer, updatePrayer, toggleArchived, deletePrayer } = usePrayers()
  const [filter, setFilter] = useState<'active' | 'archived'>('active')
  const [composing, setComposing] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')

  const activePrayers = prayers.filter((p) => !p.archived)
  const archivedPrayers = prayers.filter((p) => p.archived)
  const displayed = filter === 'active' ? activePrayers : archivedPrayers

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() && !body.trim()) return
    setSaving(true)
    try {
      await addPrayer(title, body)
      hapticSuccess()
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
    await updatePrayer(id, editTitle, editBody)
    hapticSuccess()
    setEditingId(null)
  }

  return (
    <div className="space-y-4">
      {/* Header + Filter + Add Button */}
      <div className="flex items-center justify-between gap-2">
        <Tabs
          value={filter}
          onValueChange={(v) => {
            hapticTap()
            setFilter(v as 'active' | 'archived')
          }}
        >
          <TabsList>
            <TabsTrigger value="active">Active ({activePrayers.length})</TabsTrigger>
            <TabsTrigger value="archived">Archived ({archivedPrayers.length})</TabsTrigger>
          </TabsList>
        </Tabs>

        {!composing && (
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
                  className="relative rounded-b-none border-b-0 focus-visible:z-10"
                  autoFocus
                />

                <Textarea
                  placeholder="Write your prayer… (Markdown supported: **bold**, *italic*, - lists, > quotes)"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  className="relative rounded-t-none focus-visible:z-10"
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

      {/* Prayer List */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : displayed.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {filter === 'active'
                ? 'Your prayer list is empty. Tap "Add Prayer" to write one.'
                : 'No archived prayers yet.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="divide-y divide-border">
            {displayed.map((item) => {
              const isEditing = editingId === item.id
              return (
                <div
                  key={item.id}
                  className={cn('px-4 py-3', item.archived && 'opacity-80')}
                >
                  {isEditing ? (
                    <div className="space-y-2.5 py-1">
                      <span className="block text-xs font-medium text-muted-foreground">Editing Prayer</span>
                      <div>
                        <Input
                          placeholder="Title (optional)"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="relative rounded-b-none border-b-0 focus-visible:z-10"
                          autoFocus
                        />
                        <Textarea
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          rows={3}
                          className="relative rounded-t-none focus-visible:z-10"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              void toggleArchived(item.id, item.archived)
                              setEditingId(null)
                            }}
                          >
                            {item.archived ? (
                              <>
                                <ArchiveRestore className="h-3.5 w-3.5" />
                                Restore
                              </>
                            ) : (
                              <>
                                <Archive className="h-3.5 w-3.5" />
                                Archive
                              </>
                            )}
                          </Button>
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
                        </div>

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
                      className="-mx-4 -my-3 px-4 py-3 transition-colors hover:bg-accent/40 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1 font-serif">
                        <p className="text-sm font-bold leading-snug">
                          {item.title || formatShortDate(item.createdAt)}
                        </p>
                        {item.body && (
                          <div className="text-sm italic text-foreground/85 prayer-markdown">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.body}</ReactMarkdown>
                          </div>
                        )}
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
