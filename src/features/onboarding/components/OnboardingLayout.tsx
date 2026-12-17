import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/contexts/preferences-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const ONBOARDING_STEPS = [
  '/onboarding/welcome',
  '/onboarding/plan',
  '/onboarding/reading',
  '/onboarding/audio',
  '/onboarding/ready',
] as const

export function OnboardingLayout() {
  const navigate = useNavigate()
  const { setOnboardingCompleted } = usePreferences()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const currentIndex = Math.max(
    0,
    ONBOARDING_STEPS.findIndex((step) => pathname === step),
  )
  const isFirstStep = currentIndex === 0
  const isFinalStep = currentIndex === ONBOARDING_STEPS.length - 1

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col justify-between py-3 sm:py-6">
      <div className="flex min-h-12 items-center justify-between gap-4 pb-4">
        {!isFinalStep && (
          <>
            <div
              role="progressbar"
              aria-valuenow={currentIndex + 1}
              aria-valuemin={1}
              aria-valuemax={ONBOARDING_STEPS.length}
              aria-label={`Step ${currentIndex + 1} of ${ONBOARDING_STEPS.length}`}
              className="flex items-center gap-1.5"
            >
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

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => {
                hapticTap()
                void setOnboardingCompleted(true)
                void navigate({ to: '/read', replace: true })
              }}
            >
              Skip
            </Button>
          </>
        )}
      </div>

      <div
        key={pathname}
        className={cn(
          'flex flex-1 flex-col animate-tab-enter',
          isFirstStep || isFinalStep ? 'justify-center pb-14 sm:pb-20' : 'justify-center',
        )}
      >
        <Outlet />
      </div>
    </div>
  )
}
