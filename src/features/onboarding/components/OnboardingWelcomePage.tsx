import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, BookOpen, HeartHandshake, NotebookPen } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

const PILLARS = [
  {
    icon: BookOpen,
    title: 'Read',
    description: 'Follow a structured daily Scripture plan with optional morning and evening devotionals.',
  },
  {
    icon: NotebookPen,
    title: 'Reflect',
    description: 'Write down what stood out from today’s reading in a simple, private daily journal.',
  },
  {
    icon: HeartHandshake,
    title: 'Pray',
    description: 'Keep an organized prayer list and walk through the Lord’s Prayer at your own pace.',
  },
] as const

export function OnboardingWelcomePage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6 py-2">
      <div className="space-y-3 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border bg-card shadow-xs">
          <DevoLogo className="h-10 w-10" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Welcome to Devo</h1>
          <p className="mx-auto max-w-sm text-sm text-muted-foreground leading-relaxed">
            A quiet daily rhythm for Scripture reading, reflection, and prayer—built to stay focused and distraction-free.
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="divide-y divide-border p-4">
          {PILLARS.map(({ icon: Icon, title, description }) => (
            <div key={title} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </div>
              <div className="space-y-0.5">
                <h2 className="text-sm font-medium">{title}</h2>
                <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-center">
        <Button
          type="button"
          size="lg"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/onboarding/plan', replace: true })
          }}
        >
          Get Started
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
