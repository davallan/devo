import { cn } from '@/lib/utils'

const BARS = [
  { heightClass: 'h-2.5', delayMs: 0, durationMs: 920 },
  { heightClass: 'h-3.5', delayMs: 160, durationMs: 820 },
  { heightClass: 'h-3', delayMs: 320, durationMs: 1020 },
  { heightClass: 'h-2.5', delayMs: 120, durationMs: 880 },
] as const

interface AudioPlayingIndicatorProps {
  className?: string
}

/** Compact 4-bar animated waveform indicating active audio playback. */
export function AudioPlayingIndicator({ className }: AudioPlayingIndicatorProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex h-4 w-4 items-center justify-center gap-[2px]', className)}
    >
      {BARS.map((bar, idx) => (
        <span
          key={idx}
          style={{
            animationDelay: `${bar.delayMs}ms`,
            animationDuration: `${bar.durationMs}ms`,
          }}
          className={cn(
            'w-[2px] rounded-full bg-current animate-audio-playing-bar',
            bar.heightClass,
          )}
        />
      ))}
    </span>
  )
}
