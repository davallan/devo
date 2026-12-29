import { Link } from '@tanstack/react-router'
import { ChevronRight, HeartHandshake, Plus, ScrollText } from 'lucide-react'
import { ListRowsSkeleton } from '@/components/shared/ContentSkeleton'
import { PageHeader } from '@/components/shared/PageHeader'
import { ViewModeToggle } from '@/components/shared/ViewModeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import { PrayerCardStack } from '@/features/prayers/components/PrayerCardStack'
import { PrayerListItem } from '@/features/prayers/components/PrayerListItem'
import { usePrayers } from '@/features/prayers/hooks/usePrayers'
import { hapticTap } from '@/lib/haptics'

export function PrayerListPage() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const { showToast } = useToast()
  const viewMode = readingSettings.prayerViewMode
  const { prayers, loading, syncError, reorderPrayers, deletePrayer } = usePrayers()

  const handleDeletePrayer = async (id: string) => {
    await deletePrayer(id)
    showToast({ message: 'Prayer deleted' })
  }

  const movePrayer = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta
    if (targetIndex < 0 || targetIndex >= prayers.length) return
    const nextOrder = prayers.map((p) => p.id)
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(targetIndex, 0, moved)
    void reorderPrayers(nextOrder).catch((err) => {
      console.error('Failed to reorder prayers:', err)
    })
  }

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
        <ListRowsSkeleton rows={4} label="Loading prayers…" />
      ) : syncError ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p role="alert" className="text-sm text-destructive">
              {syncError}
            </p>
          </CardContent>
        </Card>
      ) : viewMode === 'stack' ? (
        <PrayerCardStack
          prayers={prayers}
          onMovePrayer={movePrayer}
          onDeletePrayer={handleDeletePrayer}
        />
      ) : prayers.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <HeartHandshake className="h-6 w-6 text-muted-foreground/60" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No prayers yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Keep a personal list of requests and praises to return to each day.
              </p>
            </div>
            <Button asChild size="sm" onClick={() => hapticTap()}>
              <Link to="/pray/new">
                <Plus className="h-4 w-4" />
                Add Prayer
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="divide-y divide-border">
            {prayers.map((item, index) => (
              <PrayerListItem
                key={item.id}
                item={item}
                canMoveUp={index > 0}
                canMoveDown={index < prayers.length - 1}
                onMoveUp={() => movePrayer(index, -1)}
                onMoveDown={() => movePrayer(index, 1)}
                onDelete={() => handleDeletePrayer(item.id)}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
