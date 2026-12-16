import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ScrollOverflowIndicatorProps {
  visible: boolean
  fadeClassName?: string
  className?: string
}

/** Subtle bottom gradient and chevron shown when a scroll container has content below. */
export function ScrollOverflowIndicator({
  visible,
  fadeClassName = 'from-card via-card/85',
  className,
}: ScrollOverflowIndicatorProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-x-0 bottom-0 z-10 flex h-9 items-end justify-center bg-gradient-to-t to-transparent pb-1 transition-opacity duration-200',
        fadeClassName,
        visible ? 'opacity-100' : 'opacity-0',
        className,
      )}
    >
      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground/75" />
    </div>
  )
}
