import {
  BackgroundEffectSelector,
  ColorPaletteSelector,
  ThemeSelector,
} from '@/components/shared/PreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function AppearanceSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Appearance</CardTitle>
        <CardDescription>Theme, color palette, and ambient background styles.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <div className="space-y-5 pb-5">
          <ThemeSelector />
          <ColorPaletteSelector />
        </div>

        <div className="pt-5">
          <BackgroundEffectSelector />
        </div>
      </CardContent>
    </Card>
  )
}
