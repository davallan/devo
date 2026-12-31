import { Calendar, MapPin, User, Users } from 'lucide-react'
import {
  type AnyBibleEntityType,
  BIBLE_ENTITY_META,
  normalizeBibleEntityType,
} from '@/features/bible/lib/bibleEntityTheme'
import { cn } from '@/lib/utils'

interface BibleEntityIconProps {
  type: AnyBibleEntityType
  className?: string
  /** Applies the canonical semantic color for this entity type (default true). */
  colored?: boolean
}

/**
 * Canonical icon for Bible Graph study data types across Graph, Map, Timeline,
 * Entity pages, Chapter Context, and Command Palette:
 * - People: User (warm ochre)
 * - Events: Calendar (editorial indigo)
 * - Places: MapPin (cartographic teal)
 * - Groups: Users (dusty plum-rose)
 */
export function BibleEntityIcon({
  type,
  className,
  colored = true,
}: BibleEntityIconProps) {
  const kind = normalizeBibleEntityType(type)
  const colorClass = colored ? BIBLE_ENTITY_META[kind].textClass : undefined
  const mergedClass = cn('h-3.5 w-3.5 shrink-0', colorClass, className)

  switch (kind) {
    case 'person':
      return <User className={mergedClass} aria-hidden="true" />
    case 'event':
      return <Calendar className={mergedClass} aria-hidden="true" />
    case 'location':
      return <MapPin className={mergedClass} aria-hidden="true" />
    case 'group':
      return <Users className={mergedClass} aria-hidden="true" />
  }
}

/**
 * Matching geometric node glyph used on the interactive Bible Graph canvas & key:
 * - People: Circle
 * - Events: Diamond
 * - Places: Hexagon
 * - Groups: Rounded Square
 */
export function BibleEntityShapeGlyph({
  type,
  className,
  colored = true,
}: BibleEntityIconProps) {
  const kind = normalizeBibleEntityType(type)
  const colorClass = colored ? BIBLE_ENTITY_META[kind].textClass : undefined
  const mergedClass = cn('h-2.5 w-2.5 shrink-0', colorClass, className)

  if (kind === 'person') {
    return (
      <svg viewBox="0 0 12 12" className={mergedClass} aria-hidden="true">
        <circle cx="6" cy="6" r="4.5" fill="currentColor" />
      </svg>
    )
  }
  if (kind === 'event') {
    return (
      <svg viewBox="0 0 12 12" className={mergedClass} aria-hidden="true">
        <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />
      </svg>
    )
  }
  if (kind === 'location') {
    return (
      <svg viewBox="0 0 12 12" className={mergedClass} aria-hidden="true">
        <polygon points="6,1 10.33,3.5 10.33,8.5 6,11 1.67,8.5 1.67,3.5" fill="currentColor" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 12 12" className={mergedClass} aria-hidden="true">
      <rect x="2" y="2" width="8" height="8" rx="2" fill="currentColor" />
    </svg>
  )
}
