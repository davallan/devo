import { Layers, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PrayerViewMode } from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'

interface ViewModeToggleProps {
  value: PrayerViewMode
  onChange: (mode: PrayerViewMode) => void
}

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <div className="inline-flex shrink-0 rounded-lg border bg-muted/50 p-0.5">
      <Button
        type="button"
        variant={value === 'list' ? 'secondary' : 'ghost'}
        size="icon"
        className="h-7 w-7"
        onClick={() => {
          hapticTap()
          onChange('list')
        }}
        aria-label="List view"
        title="List view"
      >
        <List className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant={value === 'stack' ? 'secondary' : 'ghost'}
        size="icon"
        className="h-7 w-7"
        onClick={() => {
          hapticTap()
          onChange('stack')
        }}
        aria-label="Card stack view"
        title="Card stack view"
      >
        <Layers className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
