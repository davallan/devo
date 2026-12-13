import { Layers, List } from 'lucide-react'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import type { PrayerViewMode } from '@/contexts/preferences-context'

interface ViewModeToggleProps {
  value: PrayerViewMode
  onChange: (mode: PrayerViewMode) => void
}

const VIEW_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<PrayerViewMode>> = [
  { value: 'list', icon: List, ariaLabel: 'List view' },
  { value: 'stack', icon: Layers, ariaLabel: 'Card stack view' },
]

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <SegmentedControl
      options={VIEW_MODE_OPTIONS}
      value={value}
      onChange={onChange}
      ariaLabel="Prayer view mode"
      className="shrink-0"
    />
  )
}
