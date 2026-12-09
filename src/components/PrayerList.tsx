import { useState } from 'react'
import { Check, Edit3, Eye, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { usePrayers, type PrayerItem } from '@/hooks/usePrayers'
import { cn } from '@/lib/utils'

function formatShortDate(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export function PrayerList() {
  const { prayers, loading, addPrayer, updatePrayer, toggleAnswered, deletePrayer } = usePrayers()
  const [filter, setFilter] = useState<'active' | 'answered'>('active')
  const [composing, setComposing] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [previewMode, setPreviewMode] = useState(false)
  const [saving, setSaving] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [editPreview, setEditPreview] = useState(false)

  const activePrayers = prayers.filter((p) => !p.answered)
  const answeredPrayers = prayers.filter((p) => p.answered)
  const displayed = filter === 'active' ? activePrayers : answeredPrayers

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() && !body.trim()) return
    setSaving(true)
    try {
      await addPrayer(title, body)
      setTitle('')
      setBody('')
      setPreviewMode(false)
      setComposing(false)
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (item: PrayerItem) => {
    setEditingId(item.id)
    setEditTitle(item.title)
    setEditBody(item.body)
    setEditPreview(false)
  }

  const handleSaveEdit = async (id: string) => {
    if (!editTitle.trim() && !editBody.trim()) return
    await updatePrayer(id, editTitle, editBody)
    setEditingId(null)
  }

  return (
    <div className="space-y-4">
      {/* Header + Filter + Add Button */}
      <div className="flex items-center justify-between gap-2">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as 'active' | 'answered')}>
          <TabsList>
            <TabsTrigger value="active">Active ({activePrayers.length})</TabsTrigger>
            <TabsTrigger value="answered">Answered ({answeredPrayers.length})</TabsTrigger>
          </TabsList>
        </Tabs>

        {!composing && (
          <Button size="sm" onClick={() => setComposing(true)}>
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
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">New Prayer Request</span>
                <div className="flex items-center gap-1 rounded-md bg-muted p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer',
                      !previewMode ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground',
                    )}
                  >
                    <Edit3 className="h-3 w-3" />
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode(true)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer',
                      previewMode ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground',
                    )}
                  >
                    <Eye className="h-3 w-3" />
                    Preview
                  </button>
                </div>
              </div>

              <Input
                placeholder="Title (optional, e.g., Family, Guidance…)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              {previewMode ? (
                <div className="min-h-[110px] rounded-lg border bg-background p-3 text-sm prayer-markdown">
                  {body.trim() ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
                  ) : (
                    <p className="text-muted-foreground italic">Nothing to preview yet…</p>
                  )}
                </div>
              ) : (
                <Textarea
                  placeholder="Write your prayer… (Markdown supported: **bold**, *italic*, - lists, > quotes)"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                />
              )}

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setComposing(false)
                    setTitle('')
                    setBody('')
                    setPreviewMode(false)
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
                : 'No answered prayers recorded yet.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {displayed.map((item) => {
            const isEditing = editingId === item.id
            return (
              <Card key={item.id} className={cn(item.answered && 'opacity-85')}>
                <CardContent className="p-4 sm:p-5">
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">Editing Prayer</span>
                        <button
                          type="button"
                          onClick={() => setEditPreview(!editPreview)}
                          className="text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          {editPreview ? 'Edit Markdown' : 'Preview'}
                        </button>
                      </div>
                      <Input
                        placeholder="Title (optional)"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                      {editPreview ? (
                        <div className="min-h-[96px] rounded-lg border bg-background p-3 text-sm prayer-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{editBody}</ReactMarkdown>
                        </div>
                      ) : (
                        <Textarea
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          rows={4}
                        />
                      )}
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => handleSaveEdit(item.id)}>
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {item.title && (
                            <h3 className="font-medium text-base leading-snug">{item.title}</h3>
                          )}
                          <span className="text-xs text-muted-foreground">
                            Added {formatShortDate(item.createdAt)}
                            {item.answered && item.answeredAt
                              ? ` · Answered ${formatShortDate(item.answeredAt)}`
                              : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => toggleAnswered(item.id, item.answered)}
                            title={item.answered ? 'Move back to Active' : 'Mark as Answered'}
                            aria-label={item.answered ? 'Move back to Active' : 'Mark as Answered'}
                          >
                            {item.answered ? (
                              <RotateCcw className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Check className="h-4 w-4 text-primary" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => startEdit(item)}
                            title="Edit"
                            aria-label="Edit prayer"
                          >
                            <Pencil className="h-4 w-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:text-destructive"
                            onClick={() => deletePrayer(item.id)}
                            title="Delete"
                            aria-label="Delete prayer"
                          >
                            <Trash2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>

                      {item.body && (
                        <div className="text-sm text-foreground/90 prayer-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.body}</ReactMarkdown>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
