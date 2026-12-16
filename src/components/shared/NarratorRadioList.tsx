import { useId } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface NarratorRadioListProps {
  readers: readonly string[]
  value: string | null
  onChange: (readerId: string) => void
  onReselect?: (readerId: string) => void
  label?: string
}

/** Accessible radio group list for choosing a Bible audio narrator. */
export function NarratorRadioList({
  readers,
  value,
  onChange,
  onReselect,
  label = 'Narrator',
}: NarratorRadioListProps) {
  const groupId = useId()
  const labelId = `${groupId}-label`

  return (
    <div className="space-y-2.5">
      <span id={labelId} className="block text-sm font-medium leading-none">
        {label}
      </span>
      <RadioGroup
        aria-labelledby={labelId}
        value={value ?? ''}
        onValueChange={(nextReader) => {
          hapticTap()
          onChange(nextReader)
        }}
      >
        {readers.map((readerId) => {
          const itemId = `${groupId}-${readerId}`
          const selected = value === readerId
          return (
            <label
              key={readerId}
              htmlFor={itemId}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors',
                selected
                  ? 'border-primary/60 bg-primary/10 font-medium text-foreground'
                  : 'border-border text-foreground hover:bg-accent/50',
              )}
            >
              <RadioGroupItem
                id={itemId}
                value={readerId}
                onClick={() => {
                  if (selected && onReselect) {
                    hapticTap()
                    onReselect(readerId)
                  }
                }}
              />
              <span>{getAudioReaderLabel(readerId)}</span>
            </label>
          )
        })}
      </RadioGroup>
    </div>
  )
}
