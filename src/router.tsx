import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { BibleBrowsePage } from '@/features/bible/components/BibleBrowsePage'
import { BibleHistoryPage } from '@/features/bible/components/BibleHistoryPage'
import { BibleMarginNotesPage } from '@/features/bible/components/BibleMarginNotesPage'
import { BibleReaderPage } from '@/features/bible/components/BibleReaderPage'
import { FullBiblePage } from '@/features/bible/components/FullBiblePage'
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
import { PrivacyPolicyPage } from '@/features/settings/components/PrivacyPolicyPage'
import { SettingsPage } from '@/features/settings/components/SettingsPage'
import { TermsOfUsePage } from '@/features/settings/components/TermsOfUsePage'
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

const validatePositiveInt = (raw: unknown): number | undefined => {
  const parsed =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim()
        ? Number.parseInt(raw, 10)
        : undefined
  return typeof parsed === 'number' && Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

const validateBiblePositionSearch = (
  search: Record<string, unknown>,
): { book?: string; chapter?: number; notes?: boolean } => {
  const rawBook =
    typeof search.book === 'string' && search.book.trim()
      ? search.book.trim().toUpperCase()
      : undefined
  const chapter = validatePositiveInt(search.chapter)
  const notes =
    search.notes === true || search.notes === 'true' || search.notes === '1' ? true : undefined
  return { book: rawBook, chapter, notes }
}

const validateBibleIndexSearch = (
  search: Record<string, unknown>,
): {
  book?: string
  chapter?: number
  verse?: number
  endVerse?: number
  fromBook?: string
  fromChapter?: number
  fromVerse?: number
  notes?: boolean
} => {
  const base = validateBiblePositionSearch(search)
  const verse = validatePositiveInt(search.verse)
  const rawEndVerse = verse !== undefined ? validatePositiveInt(search.endVerse) : undefined
  const endVerse =
    rawEndVerse !== undefined && verse !== undefined && rawEndVerse >= verse
      ? rawEndVerse
      : undefined
  const fromBook =
    typeof search.fromBook === 'string' && search.fromBook.trim()
      ? search.fromBook.trim().toUpperCase()
      : undefined
  const fromChapter = fromBook ? validatePositiveInt(search.fromChapter) : undefined
  const fromVerse =
    fromBook && fromChapter !== undefined ? validatePositiveInt(search.fromVerse) : undefined
  return { ...base, verse, endVerse, fromBook, fromChapter, fromVerse }
}

const bibleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/bible',
  component: Outlet,
})

const bibleIndexRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: '/',
  validateSearch: validateBibleIndexSearch,
  component: FullBiblePage,
})

const bibleBrowseRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'browse',
  validateSearch: (
    search: Record<string, unknown>,
  ): { book?: string; chapter?: number; view?: 'books' | 'chapters' } => ({
    ...validateBiblePositionSearch(search),
    view: search.view === 'chapters' || search.view === 'books' ? search.view : undefined,
  }),
  component: BibleBrowsePage,
})

const bibleHistoryRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'history',
  component: BibleHistoryPage,
})

const bibleNotesRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'notes',
  component: BibleMarginNotesPage,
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
  validateSearch: (search: Record<string, unknown>): { from?: 'verse' } => ({
    from: search.from === 'verse' ? 'verse' : undefined,
  }),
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

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: PrivacyPolicyPage,
})

const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: TermsOfUsePage,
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
  bibleRoute.addChildren([bibleIndexRoute, bibleBrowseRoute, bibleHistoryRoute, bibleNotesRoute]),
  reflectRoute.addChildren([reflectIndexRoute, reflectEditRoute]),
  prayRoute.addChildren([prayIndexRoute, prayNewRoute, prayEditRoute, lordsPrayerRoute]),
  settingsRoute,
  copyrightRoute,
  privacyRoute,
  termsRoute,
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
