import { Layers, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PrayerViewMode } from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'

interface ViewModeToggleProps {
  value: PrayerViewMode
  onChange: (mode: PrayerViewMode) => void
}

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  const nextMode: PrayerViewMode = value === 'list' ? 'stack' : 'list'
  const isNextStack = nextMode === 'stack'
  const Icon = isNextStack ? Layers : List
  const label = isNextStack ? 'Switch to card stack view' : 'Switch to list view'

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-8 w-8 shrink-0"
      onClick={() => {
        hapticTap()
        onChange(nextMode)
      }}
      aria-label={label}
      title={label}
    >
      <Icon className="h-4 w-4" />
    </Button>
  )
}
