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
      className={cn('h-6 w-6 text-[#36537A] dark:text-[#7FA6DC]', className)}
      aria-hidden="true"
    >
      <g
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Praying hands: center seam, natural outer finger/palm contour, and angled wrist cuffs */}
        <path d="M32 6.0 L32 27.6" />
        <path d="M32 6.0 C30.0 6.2, 28.8 9.0, 28.3 12.8 C27.8 16.2, 25.8 19.8, 24.6 23.2 C23.7 25.8, 24.4 28.0, 26.2 29.4 L23.0 32.8 L27.8 34.0 C29.6 31.4, 31.2 29.3, 32 27.6" />
        <path d="M32 6.0 C34.0 6.2, 35.2 9.0, 35.7 12.8 C36.2 16.2, 38.2 19.8, 39.4 23.2 C40.3 25.8, 39.6 28.0, 37.8 29.4 L41.0 32.8 L36.2 34.0 C34.4 31.4, 32.8 29.3, 32 27.6" />

        {/* Inner thumb contours */}
        <path
          d="M27.8 26.6 C28.2 22.8, 29.2 19.0, 30.5 16.8"
          strokeWidth="1.8"
          strokeOpacity="0.78"
        />
        <path
          d="M36.2 26.6 C35.8 22.8, 34.8 19.0, 33.5 16.8"
          strokeWidth="1.8"
          strokeOpacity="0.78"
        />

        {/* Open Bible: arched top spread */}
        <path d="M32 40.4 C27.5 37.4, 19.6 36.9, 12.6 38.6 L12.6 48.8 C19.6 47.1, 27.5 47.6, 32 50.6" />
        <path d="M32 40.4 C36.5 37.4, 44.4 36.9, 51.4 38.6 L51.4 48.8 C44.4 47.1, 36.5 47.6, 32 50.6" />
        <path d="M32 40.4 L32 50.6" />

        {/* Stacked page edge */}
        <path
          d="M10.3 41.0 L10.3 50.8 C18.3 49.0, 27.0 49.6, 32 52.6 C37.0 49.6, 45.7 49.0, 53.7 50.8 L53.7 41.0"
          strokeWidth="1.6"
          strokeOpacity="0.6"
        />

        {/* Hardcover binding cradle */}
        <path
          d="M8.0 42.2 L8.0 52.8 C17.2 51.0, 26.8 51.7, 32 54.8 C37.2 51.7, 46.8 51.0, 56.0 52.8 L56.0 42.2"
          strokeWidth="2.1"
          strokeOpacity="0.88"
        />

        {/* Subtle page text lines */}
        <path d="M16.2 41.8 Q22.0 40.8 27.8 42.4" strokeWidth="1.35" strokeOpacity="0.45" />
        <path d="M16.2 45.1 Q22.0 44.1 27.8 45.7" strokeWidth="1.35" strokeOpacity="0.45" />
        <path d="M36.2 42.4 Q42.0 40.8 47.8 41.8" strokeWidth="1.35" strokeOpacity="0.45" />
        <path d="M36.2 45.7 Q42.0 44.1 47.8 45.1" strokeWidth="1.35" strokeOpacity="0.45" />

        {/* Bookmark ribbon */}
        <path
          d="M34.8 53.3 L34.8 58.6 L36.2 57.2 L37.6 58.6 L37.6 52.5"
          strokeWidth="1.75"
          strokeOpacity="0.9"
        />
      </g>
    </svg>
  )
}
