import { Link } from '@tanstack/react-router'
import { ChevronRight, Plus, ScrollText } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { ViewModeToggle } from '@/components/shared/ViewModeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { PrayerCardStack } from '@/features/prayers/components/PrayerCardStack'
import { PrayerListItem } from '@/features/prayers/components/PrayerListItem'
import { usePrayerReorder } from '@/features/prayers/hooks/usePrayerReorder'
import { usePrayers } from '@/features/prayers/hooks/usePrayers'
import { hapticTap } from '@/lib/haptics'

export function PrayerListPage() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const viewMode = readingSettings.prayerViewMode
  const { prayers, loading, syncError, reorderPrayers } = usePrayers()

  const {
    draggingId,
    displayed,
    setRowRef,
    handleDragHandlePointerDown,
    handleDragHandlePointerMove,
    handleDragHandlePointerEnd,
    handleDragHandlePointerCancel,
    handleDragHandleKeyDown,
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
                void updateReadingSettings({ prayerViewMode })
              }}
            />
            <Button size="sm" asChild onClick={() => hapticTap()}>
              <Link to="/pray/new">
                <Plus className="h-4 w-4" />
                Add Prayer
              </Link>
            </Button>
          </>
        }
      />

      <Link
        to="/pray/lords-prayer"
        onClick={() => hapticTap()}
        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/50"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ScrollText className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-sm font-semibold text-foreground">
              Pray through the Lord’s Prayer
            </p>
            <p className="text-xs text-muted-foreground">
              Use Matthew 6:9–13 as a guided model for your prayer time
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>

      {loading ? (
        <LoadingSpinner />
      ) : syncError ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p role="alert" className="text-sm text-destructive">
              {syncError}
            </p>
          </CardContent>
        </Card>
      ) : viewMode === 'stack' ? (
        <PrayerCardStack prayers={displayed} />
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
                setRowRef={(el) => setRowRef(item.id, el)}
                onDragPointerDown={(e) => handleDragHandlePointerDown(e, item.id)}
                onDragPointerMove={handleDragHandlePointerMove}
                onDragPointerEnd={handleDragHandlePointerEnd}
                onDragPointerCancel={handleDragHandlePointerCancel}
                onDragKeyDown={(e) => handleDragHandleKeyDown(e, item.id)}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
