import { cn } from '@/lib/utils'

interface DevoLogoProps {
  className?: string
}

export function DevoLogo({ className }: DevoLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn('h-6 w-6', className)}
      aria-hidden="true"
    >
      <g
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Praying hands above the book */}
        <path d="M32 10 L32 31" />
        <path d="M32 10 C29.5 14, 26 21, 24.5 26 C23.8 28.5, 25 31, 27.5 32 L32 31" />
        <path d="M32 10 C34.5 14, 38 21, 39.5 26 C40.2 28.5, 39 31, 36.5 32 L32 31" />

        {/* Open book base */}
        <path d="M32 38 C27.5 35.2, 19.5 34.8, 12 36.5 L12 46.5 C19.5 44.8, 27.5 45.2, 32 48" />
        <path d="M32 38 C36.5 35.2, 44.5 34.8, 52 36.5 L52 46.5 C44.5 44.8, 36.5 45.2, 32 48" />
        <path d="M32 38 L32 48" />
        <path
          d="M10 49.5 C18 47.8, 26.8 48.5, 32 51.5 C37.2 48.5, 46 47.8, 54 49.5"
          strokeWidth="2.2"
          strokeOpacity="0.75"
        />
      </g>
    </svg>
  )
}
