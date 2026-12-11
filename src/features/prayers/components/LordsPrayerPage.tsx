import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { CardStack } from '@/components/shared/CardStack'
import { PageHeader } from '@/components/shared/PageHeader'
import { StackCardLayout } from '@/components/shared/StackCardLayout'
import { ViewModeToggle } from '@/components/shared/ViewModeToggle'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { LORDS_PRAYER_SECTIONS } from '@/features/prayers/data/lordsPrayer'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function LordsPrayerPage() {
  const navigate = useNavigate()
  const { readingSettings, updateReadingSettings } = usePreferences()
  const viewMode = readingSettings.prayerViewMode
  const readingTextClass = cn(
    'font-reading text-muted-foreground',
    `esv-font-${readingSettings.fontFamily}`,
    `esv-size-${readingSettings.fontSize}`,
    `esv-spacing-${readingSettings.lineSpacing}`,
  )

  const goBackToPrayers = () => {
    void navigate({ to: '/pray' })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="The Lord’s Prayer"
        subtitle="Matthew 6:9–13 (ESV) · A model for daily prayer"
        onBack={goBackToPrayers}
        backLabel="Back to prayers"
        actions={
          <ViewModeToggle
            value={viewMode}
            onChange={(prayerViewMode) => void updateReadingSettings({ prayerViewMode })}
          />
        }
      />

      {viewMode === 'list' && (
        <p className="px-1 text-sm leading-relaxed text-muted-foreground">
          Jesus gave this prayer not as a script to repeat mechanically, but as a pattern to shape
          your heart. Move slowly through each line, turning it into your own words of praise,
          surrender, dependence, confession, and watchfulness.
        </p>
      )}

      {viewMode === 'stack' ? (
        <CardStack
          items={LORDS_PRAYER_SECTIONS}
          getKey={(section) => section.verse}
          onComplete={() => {
            hapticTap()
            goBackToPrayers()
          }}
          renderEndAction={() => (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                goBackToPrayers()
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Done
            </Button>
          )}
          renderCard={(section, index) => (
            <StackCardLayout
              eyebrow={section.theme}
              title={section.verse}
              index={index}
              total={LORDS_PRAYER_SECTIONS.length}
            >
              <p className={readingTextClass}>{section.prompt}</p>
            </StackCardLayout>
          )}
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="divide-y divide-border">
              {LORDS_PRAYER_SECTIONS.map((section) => (
                <div key={section.verse} className="space-y-2 px-4 py-4 sm:px-5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                      {section.theme}
                    </p>
                    <p className="font-reading text-lg font-medium leading-snug text-foreground">
                      {section.verse}
                    </p>
                  </div>
                  <p className={readingTextClass}>{section.prompt}</p>
                </div>
              ))}
            </div>
          </Card>

          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                hapticTap()
                goBackToPrayers()
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Prayer List
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
