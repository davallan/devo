import { useState } from 'react'
import { Check, Loader2, Trash2 } from 'lucide-react'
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
import {
  HIGHLIGHT_COLOR_OPTIONS,
  type HighlightCategory,
  type HighlightColorKey,
} from '@/features/bible/lib/highlights'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface HighlightCategoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingCategory?: HighlightCategory | null
  onSave: (name: string, color: HighlightColorKey) => Promise<void>
  onDelete?: (id: string) => Promise<void>
}

function HighlightCategoryForm({
  editingCategory,
  onSave,
  onDelete,
  onClose,
}: {
  editingCategory?: HighlightCategory | null
  onSave: (name: string, color: HighlightColorKey) => Promise<void>
  onDelete?: (id: string) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(editingCategory?.name ?? '')
  const [color, setColor] = useState<HighlightColorKey>(editingCategory?.color ?? 'amber')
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
      await onSave(trimmed, color)
      hapticSuccess()
      onClose()
    } catch {
      setError('Could not save category. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editingCategory || !onDelete || saving || deleting) return
    setError(null)
    setDeleting(true)
    try {
      await onDelete(editingCategory.id)
      hapticTap()
      onClose()
    } catch {
      setError('Could not delete category. Please try again.')
      setDeleting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="highlight-category-name" className="text-xs font-medium text-foreground">
          Category name
        </label>
        <Input
          id="highlight-category-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Promises, Prayer, Comfort"
          maxLength={32}
          autoFocus
          autoComplete="off"
          required
        />
      </div>

      <div className="space-y-2">
        <span className="text-xs font-medium text-foreground">Color</span>
        <div
          role="radiogroup"
          aria-label="Highlight color"
          className="flex flex-wrap items-center gap-2.5"
        >
          {HIGHLIGHT_COLOR_OPTIONS.map((option) => {
            const selected = color === option.key
            return (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                title={option.label}
                onClick={() => {
                  hapticTap()
                  setColor(option.key)
                }}
                className={cn(
                  'relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-transform',
                  option.swatchClassName,
                  selected
                    ? 'scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-card'
                    : 'opacity-80 hover:opacity-100',
                )}
              >
                {selected && (
                  <Check className={cn('h-4 w-4', option.checkClassName)} aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {editingCategory && onDelete && (
        <p className="text-xs text-muted-foreground">
          Deleting a category keeps your highlights and reverts them to the default theme color.
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
        <div>
          {editingCategory && onDelete && (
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
            <span>{editingCategory ? 'Save' : 'Create'}</span>
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

export function HighlightCategoryDialog({
  open,
  onOpenChange,
  editingCategory = null,
  onSave,
  onDelete,
}: HighlightCategoryDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif">
            {editingCategory ? 'Edit Category' : 'New Highlight Category'}
          </DialogTitle>
          <DialogDescription>
            Organize Scripture highlights with named colors.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <HighlightCategoryForm
            key={editingCategory?.id ?? 'new'}
            editingCategory={editingCategory}
            onSave={onSave}
            onDelete={onDelete}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
