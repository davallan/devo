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
import { LordsPrayerPage } from '@/features/prayers/components/LordsPrayerPage'
import { PrayerListPage } from '@/features/prayers/components/PrayerListPage'
import { ReflectJournalPage } from '@/features/reflect/components/ReflectJournalPage'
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

const reflectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reflect',
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: isValidDateKey(search.date) ? search.date : undefined,
  }),
  component: ReflectJournalPage,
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
  reflectRoute,
  prayRoute.addChildren([prayIndexRoute, lordsPrayerRoute]),
  settingsRoute,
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
