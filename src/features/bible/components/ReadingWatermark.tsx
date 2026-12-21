import { DevoLogo } from '@/components/shared/DevoLogo'

/** Centered subtle app-logo watermark providing extra bottom scroll padding on reading pages. */
export function ReadingWatermark() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center py-12 sm:py-16">
      <DevoLogo className="h-16 w-16 opacity-20 sm:h-20 sm:w-20" />
    </div>
  )
}
