import { useState } from 'react'
import { GripVertical, Trash2 } from 'lucide-react'
import { AdaptiveForm } from '@/components/shared/AdaptiveForm'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { Button } from '@/components/ui/button'
import { PrayerFormFields } from '@/features/prayers/components/PrayerFormFields'
import type { PrayerItem } from '@/features/prayers/hooks/usePrayers'
import { formatShortDate } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PrayerListItemProps {
  item: PrayerItem
  showDragHandle: boolean
  isDragging: boolean
  isEditing: boolean
  setRowRef: (el: HTMLDivElement | null) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onSaveEdit: (id: string, title: string, body: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onDragPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void
  onDragPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void
  onDragPointerEnd: (e: React.PointerEvent<HTMLButtonElement>) => void
}

export function PrayerListItem({
  item,
  showDragHandle,
  isDragging,
  isEditing,
  setRowRef,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerEnd,
}: PrayerListItemProps) {
  const [editTitle, setEditTitle] = useState(item.title)
  const [editBody, setEditBody] = useState(item.body)

  const formattedDate = formatShortDate(item.createdAt)

  const handleEnterEdit = () => {
    hapticTap()
    setEditTitle(item.title)
    setEditBody(item.body)
    onStartEdit()
  }

  return (
    <div
      ref={setRowRef}
      className={cn(
        'px-4 py-3 transition-colors',
        isDragging && 'relative z-20 bg-accent/60 shadow-sm ring-1 ring-primary/40',
      )}
    >
      {isEditing ? (
        <AdaptiveForm
          title="Editing Prayer"
          defaultPortalOpen
          onPortalClose={onCancelEdit}
          onSubmit={(e) => {
            e.preventDefault()
            if (!editTitle.trim()) return
            hapticSuccess()
            void onSaveEdit(item.id, editTitle, editBody)
          }}
          className="space-y-2.5 py-1"
        >
          {({ isPortal }) => (
            <>
              {!isPortal && (
                <span className="block text-xs font-medium text-muted-foreground">
                  Editing Prayer
                </span>
              )}
              <PrayerFormFields
                title={editTitle}
                body={editBody}
                onTitleChange={setEditTitle}
                onBodyChange={setEditBody}
                autoFocusTitle
                bodyPlaceholder=""
                layout={isPortal ? 'fillHeight' : 'autoGrow'}
                rows={3}
              />
              <div className="flex shrink-0 items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    void onDelete(item.id)
                    onCancelEdit()
                  }}
                  title="Delete"
                  aria-label="Delete prayer"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={onCancelEdit}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={!editTitle.trim()}>
                    Save
                  </Button>
                </div>
              </div>
            </>
          )}
        </AdaptiveForm>
      ) : (
        <div className="-mx-4 -my-3 flex items-stretch">
          {showDragHandle && (
            <button
              type="button"
              onPointerDown={onDragPointerDown}
              onPointerMove={onDragPointerMove}
              onPointerUp={onDragPointerEnd}
              onPointerCancel={onDragPointerEnd}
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
            onClick={handleEnterEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                handleEnterEdit()
              }
            }}
            className={cn(
              'min-w-0 flex-1 py-4 pr-4 sm:pr-5 transition-colors hover:bg-accent/40 cursor-pointer',
              showDragHandle ? 'pl-2' : 'px-4 sm:px-5',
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
                <MarkdownContent className="text-sm leading-relaxed text-muted-foreground">
                  {item.body}
                </MarkdownContent>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
