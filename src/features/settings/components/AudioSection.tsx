import { AudioPreferenceControls } from '@/components/shared/AudioPreferenceControls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function AudioSection() {
  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Audio</CardTitle>
        <CardDescription>Choose your preferred narrator and playback speed.</CardDescription>
      </CardHeader>
      <CardContent>
        <AudioPreferenceControls />
      </CardContent>
    </Card>
  )
}
