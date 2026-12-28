import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { usePreferences } from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'

export function ExperimentalSection() {
  const { readingSettings, updateReadingSettings } = usePreferences()

  return (
    <Card>
      <CardHeader className="pb-6">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Experimental</CardTitle>
          <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
            Beta
          </Badge>
        </div>
        <CardDescription>
          Preview early features that are still being refined.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="space-y-0.5">
            <span className="block text-sm">Command Palette</span>
            <p className="text-[11px] text-muted-foreground">
              Quickly jump to verses, pages, and actions via ⌘K / Ctrl+K, the header button, or the
              mobile nav bar
            </p>
          </div>
          <Checkbox
            checked={readingSettings.commandPaletteEnabled}
            onCheckedChange={(val) => {
              hapticTap()
              void updateReadingSettings({ commandPaletteEnabled: Boolean(val) })
            }}
          />
        </label>
      </CardContent>
    </Card>
  )
}
