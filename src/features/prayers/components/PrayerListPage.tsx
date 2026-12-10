import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronRight, Plus } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { ViewModeToggle } from '@/components/shared/ViewModeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { PrayerCardStack } from '@/features/prayers/components/PrayerCardStack'
import { PrayerComposer } from '@/features/prayers/components/PrayerComposer'
import { PrayerListItem } from '@/features/prayers/components/PrayerListItem'
import { usePrayerReorder } from '@/features/prayers/hooks/usePrayerReorder'
import { usePrayers } from '@/features/prayers/hooks/usePrayers'
import { hapticTap } from '@/lib/haptics'

export function PrayerListPage() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const viewMode = readingSettings.prayerViewMode
  const { prayers, loading, addPrayer, updatePrayer, deletePrayer, reorderPrayers } = usePrayers()
  const [composing, setComposing] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const {
    draggingId,
    displayed,
    setRowRef,
    handleDragHandlePointerDown,
    handleDragHandlePointerMove,
    handleDragHandlePointerEnd,
  } = usePrayerReorder(prayers, reorderPrayers)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prayers"
        actions={
          <>
            <ViewModeToggle
              value={viewMode}
              onChange={(prayerViewMode) => {
                if (prayerViewMode === 'stack') setComposing(false)
                void updateReadingSettings({ prayerViewMode })
              }}
            />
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
          </>
        }
      />

      {composing && (
        <PrayerComposer
          onSave={addPrayer}
          onCancel={() => setComposing(false)}
        />
      )}

      <Link
        to="/pray/lords-prayer"
        onClick={() => hapticTap()}
        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/50"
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
      </Link>

      {loading ? (
        <LoadingSpinner />
      ) : viewMode === 'stack' ? (
        <PrayerCardStack prayers={displayed} onAddPrayer={addPrayer} />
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
            {displayed.map((item) => (
              <PrayerListItem
                key={item.id}
                item={item}
                showDragHandle={displayed.length > 1}
                isDragging={draggingId === item.id}
                isEditing={editingId === item.id}
                setRowRef={(el) => setRowRef(item.id, el)}
                onStartEdit={() => setEditingId(item.id)}
                onCancelEdit={() => setEditingId(null)}
                onSaveEdit={async (id, nextTitle, nextBody) => {
                  await updatePrayer(id, nextTitle, nextBody)
                  setEditingId(null)
                }}
                onDelete={deletePrayer}
                onDragPointerDown={(e) => handleDragHandlePointerDown(e, item.id)}
                onDragPointerMove={handleDragHandlePointerMove}
                onDragPointerEnd={handleDragHandlePointerEnd}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
