import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const ONBOARDING_STEPS = [
  '/onboarding/welcome',
  '/onboarding/plan',
  '/onboarding/practice',
  '/onboarding/ready',
] as const

export function OnboardingLayout() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const currentIndex = Math.max(
    0,
    ONBOARDING_STEPS.findIndex((step) => pathname === step),
  )

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col justify-between py-3 sm:py-6">
      <div className="flex items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" aria-label={`Step ${currentIndex + 1} of ${ONBOARDING_STEPS.length}`}>
            {ONBOARDING_STEPS.map((step, index) => (
              <span
                key={step}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-200',
                  index <= currentIndex ? 'w-6 bg-primary' : 'w-3 bg-border',
                )}
              />
            ))}
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {currentIndex + 1} / {ONBOARDING_STEPS.length}
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/read' })
          }}
        >
          Skip
        </Button>
      </div>

      <div key={pathname} className="flex flex-1 flex-col justify-center animate-tab-enter">
        <Outlet />
      </div>
    </div>
  )
}
