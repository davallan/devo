import {
  BackgroundEffectSelector,
  ColorPaletteSelector,
  HapticFeedbackToggle,
  ThemeSelector,
} from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function AppearanceSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Appearance</CardTitle>
        <CardDescription>
          Theme, color palette, ambient background styles, and haptic feedback.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="space-y-5 pb-5">
          <ThemeSelector />
          <ColorPaletteSelector />
        </div>

        <div className="py-5">
          <BackgroundEffectSelector />
        </div>

        <div className="pt-5">
          <HapticFeedbackToggle />
        </div>
      </CardContent>
    </Card>
  )
}
