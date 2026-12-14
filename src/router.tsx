import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { BibleReaderPage } from '@/features/bible/components/BibleReaderPage'
import { OnboardingAudioPage } from '@/features/onboarding/components/OnboardingAudioPage'
import { OnboardingLayout } from '@/features/onboarding/components/OnboardingLayout'
import { OnboardingPlanPage } from '@/features/onboarding/components/OnboardingPlanPage'
import { OnboardingReadingPage } from '@/features/onboarding/components/OnboardingReadingPage'
import { OnboardingReadyPage } from '@/features/onboarding/components/OnboardingReadyPage'
import { OnboardingWelcomePage } from '@/features/onboarding/components/OnboardingWelcomePage'
import { LordsPrayerPage } from '@/features/prayers/components/LordsPrayerPage'
import { PrayerFormPage } from '@/features/prayers/components/PrayerFormPage'
import { PrayerListPage } from '@/features/prayers/components/PrayerListPage'
import { ReflectFormPage } from '@/features/reflect/components/ReflectFormPage'
import { ReflectJournalPage } from '@/features/reflect/components/ReflectJournalPage'
import { CopyrightPage } from '@/features/settings/components/CopyrightPage'
import { SettingsPage } from '@/features/settings/components/SettingsPage'
import { isValidDateKey } from '@/lib/date'
import { queryClient } from '@/lib/queryClient'

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/read' })
  },
})

const readRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/read',
  validateSearch: (search: Record<string, unknown>): { date?: string; passage?: string } => ({
    date: isValidDateKey(search.date) ? search.date : undefined,
    passage: typeof search.passage === 'string' && search.passage ? search.passage : undefined,
  }),
  component: BibleReaderPage,
})

const validateReflectSearch = (search: Record<string, unknown>): { date?: string } => ({
  date: isValidDateKey(search.date) ? search.date : undefined,
})

const reflectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reflect',
  component: Outlet,
})

const reflectIndexRoute = createRoute({
  getParentRoute: () => reflectRoute,
  path: '/',
  validateSearch: validateReflectSearch,
  component: ReflectJournalPage,
})

const reflectEditRoute = createRoute({
  getParentRoute: () => reflectRoute,
  path: 'edit',
  validateSearch: validateReflectSearch,
  component: ReflectFormPage,
})

const prayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pray',
  component: Outlet,
})

const prayIndexRoute = createRoute({
  getParentRoute: () => prayRoute,
  path: '/',
  component: PrayerListPage,
})

const prayNewRoute = createRoute({
  getParentRoute: () => prayRoute,
  path: 'new',
  component: PrayerFormPage,
})

const prayEditRoute = createRoute({
  getParentRoute: () => prayRoute,
  path: '$prayerId/edit',
  component: PrayerFormPage,
})

const lordsPrayerRoute = createRoute({
  getParentRoute: () => prayRoute,
  path: 'lords-prayer',
  component: LordsPrayerPage,
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
})

const copyrightRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/copyright',
  component: CopyrightPage,
})

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  component: OnboardingLayout,
})

const onboardingIndexRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/onboarding/welcome' })
  },
})

const onboardingWelcomeRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: 'welcome',
  component: OnboardingWelcomePage,
})

const onboardingPlanRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: 'plan',
  component: OnboardingPlanPage,
})

const onboardingReadingRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: 'reading',
  component: OnboardingReadingPage,
})

const onboardingAudioRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: 'audio',
  component: OnboardingAudioPage,
})

const onboardingReadyRoute = createRoute({
  getParentRoute: () => onboardingRoute,
  path: 'ready',
  component: OnboardingReadyPage,
})

const catchAllRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '$',
  beforeLoad: () => {
    throw redirect({ to: '/read' })
  },
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  readRoute,
  reflectRoute.addChildren([reflectIndexRoute, reflectEditRoute]),
  prayRoute.addChildren([prayIndexRoute, prayNewRoute, prayEditRoute, lordsPrayerRoute]),
  settingsRoute,
  copyrightRoute,
  onboardingRoute.addChildren([
    onboardingIndexRoute,
    onboardingWelcomeRoute,
    onboardingPlanRoute,
    onboardingReadingRoute,
    onboardingAudioRoute,
    onboardingReadyRoute,
  ]),
  catchAllRoute,
])

export const router = createRouter({
  routeTree,
  context: { queryClient },
  scrollRestoration: true,
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
