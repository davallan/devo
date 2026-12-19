import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/contexts/preferences-context'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const BASE_ONBOARDING_STEPS = [
  '/onboarding/welcome',
  '/onboarding/plan',
  '/onboarding/reading',
  '/onboarding/audio',
  '/onboarding/ready',
] as const

const FULL_ONBOARDING_STEPS = [
  '/onboarding/welcome',
  '/onboarding/plan',
  '/onboarding/reading',
  '/onboarding/audio',
  '/onboarding/install',
  '/onboarding/ready',
] as const

export function OnboardingLayout() {
  const navigate = useNavigate()
  const { setOnboardingCompleted } = usePreferences()
  const { canPromptNative, showIosInstructions, isInstalled } = usePwaInstall()
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  const includeInstallStep =
    pathname === '/onboarding/install' ||
    (!isInstalled && (canPromptNative || showIosInstructions))
  const steps = includeInstallStep ? FULL_ONBOARDING_STEPS : BASE_ONBOARDING_STEPS

  const currentIndex = Math.max(
    0,
    steps.findIndex((step) => pathname === step),
  )
  const isFirstStep = currentIndex === 0
  const isFinalStep = currentIndex === steps.length - 1

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-between py-2 sm:py-4">
      <div className="flex min-h-12 items-center justify-between gap-4 pb-4">
        {!isFinalStep && (
          <>
            <div
              role="progressbar"
              aria-valuenow={currentIndex + 1}
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-label={`Step ${currentIndex + 1} of ${steps.length}`}
              className="flex items-center gap-1.5"
            >
              {steps.map((step, index) => (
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
