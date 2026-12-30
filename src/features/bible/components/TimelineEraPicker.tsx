import { useState } from 'react'
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface TimelineEraPickerProps {
  selectedEra: BiblicalEraId
  onSelectEra: (era: BiblicalEraId) => void
}

/**
 * Compact era filter trigger pill + picker dialog mirroring `SearchScopePicker`,
 * designed to sit cleanly on a single line alongside the Landmarks / All toggle.
 */
export function TimelineEraPicker({ selectedEra, onSelectEra }: TimelineEraPickerProps) {
  const [open, setOpen] = useState(false)

  const activeEra =
    selectedEra === 'all' ? null : (BIBLICAL_ERAS.find((e) => e.id === selectedEra) ?? null)
  const isFiltered = activeEra !== null
  const triggerLabel = activeEra ? activeEra.shortLabel : 'All Eras'

  const selectAndClose = (nextEra: BiblicalEraId) => {
    hapticTap()
    onSelectEra(nextEra)
    setOpen(false)
  }

  return (
    <>
      <div
        className={cn(
          'inline-flex h-9 min-w-0 max-w-full shrink items-center rounded-lg border text-xs font-medium transition-colors',
          isFiltered
            ? 'border-primary/35 bg-primary/10 text-primary'
            : 'border-border bg-background/80 text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <button
          type="button"
          onClick={() => {
            hapticTap()
            setOpen(true)
          }}
          aria-label={`Timeline era filter: ${triggerLabel}. Change filter`}
          className={cn(
            'inline-flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isFiltered ? 'rounded-l-lg hover:bg-primary/10' : 'rounded-lg',
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{triggerLabel}</span>
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 shrink-0 opacity-70',
              isFiltered && 'hidden sm:inline',
            )}
            aria-hidden="true"
          />
        </button>

        {isFiltered && (
          <button
            type="button"
            aria-label="Clear era filter"
            onClick={() => {
              hapticTap()
              onSelectEra('all')
            }}
            className="inline-flex h-full shrink-0 cursor-pointer items-center justify-center rounded-r-lg border-l border-primary/25 px-2 text-primary/80 transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[82vh] flex-col gap-3 p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-base">Filter by Era</DialogTitle>
            <DialogDescription className="text-xs">
              Focus the timeline on a specific period of biblical history.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            <button
              type="button"
              onClick={() => selectAndClose('all')}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selectedEra === 'all'
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/70 bg-background/60 text-foreground hover:bg-accent',
              )}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">All Eras</p>
                <p className="text-[11px] text-muted-foreground">Creation through the Early Church</p>
              </div>
              {selectedEra === 'all' && (
                <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              )}
            </button>

            {BIBLICAL_ERAS.map((era) => {
              const isSelected = selectedEra === era.id
              return (
                <button
                  key={era.id}
                  type="button"
                  onClick={() => selectAndClose(era.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary/40 bg-primary/12 text-primary'
                      : 'border-border/70 bg-background/60 text-foreground hover:bg-accent',
                  )}
                >
                  <div className="min-w-0">
                    <p className="font-serif text-sm font-semibold leading-snug">{era.label}</p>
                    <p className="text-[11px] text-muted-foreground">{era.rangeLabel}</p>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
