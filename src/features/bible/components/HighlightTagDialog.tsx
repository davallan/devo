import { useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { HighlightTag } from '@/features/bible/lib/highlights'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

interface HighlightTagDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingTag?: HighlightTag | null
  onSave: (name: string) => Promise<void>
  onDelete?: (id: string) => Promise<void>
}

function HighlightTagForm({
  editingTag,
  onSave,
  onDelete,
  onClose,
}: {
  editingTag?: HighlightTag | null
  onSave: (name: string) => Promise<void>
  onDelete?: (id: string) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(editingTag?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || saving || deleting) return
    setError(null)
    setSaving(true)
    try {
      await onSave(trimmed)
      hapticSuccess()
      onClose()
    } catch {
      setError('Could not save tag. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editingTag || !onDelete || saving || deleting) return
    setError(null)
    setDeleting(true)
    try {
      await onDelete(editingTag.id)
      hapticTap()
      onClose()
    } catch {
      setError('Could not delete tag. Please try again.')
      setDeleting(false)
    }
  }

  return (
    <form autoComplete="off" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="highlight-tag-label" className="text-xs font-medium text-foreground">
          Tag name
        </label>
        <Input
          id="highlight-tag-label"
          type="search"
          inputMode="text"
          enterKeyHint="done"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Promises, Prayer, Comfort"
          maxLength={32}
          autoFocus
          autoComplete="off"
          autoCapitalize="words"
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          data-form-type="other"
          className="[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          required
        />
      </div>

      {editingTag && onDelete && (
        <p className="text-xs text-muted-foreground">
          Deleting a tag keeps your highlights and removes this tag from them.
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
        <div>
          {editingTag && onDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving || deleting}
              onClick={() => void handleDelete()}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>Delete</span>
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving || deleting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving || deleting || !name.trim()}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{editingTag ? 'Save' : 'Create'}</span>
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

export function HighlightTagDialog({
  open,
  onOpenChange,
  editingTag = null,
  onSave,
  onDelete,
}: HighlightTagDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif">
            {editingTag ? 'Edit Tag' : 'New Tag'}
          </DialogTitle>
          <DialogDescription>
            Tag highlighted Scripture passages so you can organize and revisit them.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <HighlightTagForm
            key={editingTag?.id ?? 'new'}
            editingTag={editingTag}
            onSave={onSave}
            onDelete={onDelete}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
