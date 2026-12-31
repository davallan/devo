import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { IndexRedirect } from '@/features/welcome/components/IndexRedirect'
import { isValidDateKey } from '@/lib/date'
import { queryClient } from '@/lib/queryClient'

const WelcomePage = lazyRouteComponent(
  () => import('@/features/welcome/components/WelcomePage'),
  'WelcomePage',
)

const AuthScreen = lazyRouteComponent(
  () => import('@/features/auth/components/AuthScreen'),
  'AuthScreen',
)
const BibleReaderPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleReaderPage'),
  'BibleReaderPage',
)
const FullBiblePage = lazyRouteComponent(
  () => import('@/features/bible/components/FullBiblePage'),
  'FullBiblePage',
)
const BibleBrowsePage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleBrowsePage'),
  'BibleBrowsePage',
)
const BibleHistoryPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleHistoryPage'),
  'BibleHistoryPage',
)
const BibleHighlightsPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleHighlightsPage'),
  'BibleHighlightsPage',
)
const BibleBookmarksPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleBookmarksPage'),
  'BibleBookmarksPage',
)
const BibleMarginNotesPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleMarginNotesPage'),
  'BibleMarginNotesPage',
)
const BibleSearchPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleSearchPage'),
  'BibleSearchPage',
)
const VerseImageStudioPage = lazyRouteComponent(
  () => import('@/features/bible/components/VerseImageStudioPage'),
  'VerseImageStudioPage',
)
const BibleTimelinePage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleTimelinePage'),
  'BibleTimelinePage',
)
const BibleGraphMapPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleGraphMapPage'),
  'BibleGraphMapPage',
)
const BibleMapPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleMapPage'),
  'BibleMapPage',
)
const BibleEntityPage = lazyRouteComponent(
  () => import('@/features/bible/components/BibleEntityPage'),
  'BibleEntityPage',
)
const ReflectJournalPage = lazyRouteComponent(
  () => import('@/features/reflect/components/ReflectJournalPage'),
  'ReflectJournalPage',
)
const ReflectArchivePage = lazyRouteComponent(
  () => import('@/features/reflect/components/ReflectArchivePage'),
  'ReflectArchivePage',
)
const ReflectFormPage = lazyRouteComponent(
  () => import('@/features/reflect/components/ReflectFormPage'),
  'ReflectFormPage',
)
const PrayerListPage = lazyRouteComponent(
  () => import('@/features/prayers/components/PrayerListPage'),
  'PrayerListPage',
)
const PrayerFormPage = lazyRouteComponent(
  () => import('@/features/prayers/components/PrayerFormPage'),
  'PrayerFormPage',
)
const LordsPrayerPage = lazyRouteComponent(
  () => import('@/features/prayers/components/LordsPrayerPage'),
  'LordsPrayerPage',
)
const SettingsPage = lazyRouteComponent(
  () => import('@/features/settings/components/SettingsPage'),
  'SettingsPage',
)
const CopyrightPage = lazyRouteComponent(
  () => import('@/features/settings/components/CopyrightPage'),
  'CopyrightPage',
)
const PrivacyPolicyPage = lazyRouteComponent(
  () => import('@/features/settings/components/PrivacyPolicyPage'),
  'PrivacyPolicyPage',
)
const TermsOfUsePage = lazyRouteComponent(
  () => import('@/features/settings/components/TermsOfUsePage'),
  'TermsOfUsePage',
)
const OnboardingLayout = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingLayout'),
  'OnboardingLayout',
)
const OnboardingWelcomePage = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingWelcomePage'),
  'OnboardingWelcomePage',
)
const OnboardingPlanPage = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingPlanPage'),
  'OnboardingPlanPage',
)
const OnboardingReadingPage = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingReadingPage'),
  'OnboardingReadingPage',
)
const OnboardingAudioPage = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingAudioPage'),
  'OnboardingAudioPage',
)
const OnboardingReadyPage = lazyRouteComponent(
  () => import('@/features/onboarding/components/OnboardingReadyPage'),
  'OnboardingReadyPage',
)

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: IndexRedirect,
})

const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/welcome',
  component: WelcomePage,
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
  fromSearch?: string
  fromSearchTestament?: 'OT' | 'NT'
  fromSearchBook?: string
  fromSearchMode?: 'keyword' | 'semantic'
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
  const fromVerse = fromChapter !== undefined ? validatePositiveInt(search.fromVerse) : undefined
  const fromSearch =
    typeof search.fromSearch === 'string' && search.fromSearch.trim()
      ? search.fromSearch.trim()
      : undefined
  const fromSearchTestament =
    fromSearch && (search.fromSearchTestament === 'OT' || search.fromSearchTestament === 'NT')
      ? search.fromSearchTestament
      : undefined
  const fromSearchBook =
    fromSearch && typeof search.fromSearchBook === 'string' && search.fromSearchBook.trim()
      ? search.fromSearchBook.trim().toUpperCase()
      : undefined
  const fromSearchMode =
    fromSearch && (search.fromSearchMode === 'keyword' || search.fromSearchMode === 'semantic')
      ? search.fromSearchMode
      : undefined
  return {
    ...base,
    verse,
    endVerse,
    fromBook,
    fromChapter,
    fromVerse,
    fromSearch,
    fromSearchTestament,
    fromSearchBook,
    fromSearchMode,
  }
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

const bibleHighlightsRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'highlights',
  component: BibleHighlightsPage,
})

const bibleBookmarksRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'bookmarks',
  component: BibleBookmarksPage,
})

const bibleNotesRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'notes',
  component: BibleMarginNotesPage,
})

const bibleSearchRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'search',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    q?: string
    testament?: 'OT' | 'NT'
    book?: string
    mode?: 'keyword' | 'semantic'
  } => ({
    q: typeof search.q === 'string' && search.q.trim() ? search.q : undefined,
    testament: search.testament === 'OT' || search.testament === 'NT' ? search.testament : undefined,
    book:
      typeof search.book === 'string' && search.book.trim()
        ? search.book.trim().toUpperCase()
        : undefined,
    mode:
      search.mode === 'semantic' || search.mode === 'keyword' ? search.mode : undefined,
  }),
  component: BibleSearchPage,
})

const bibleVerseImageRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'verse-image',
  component: VerseImageStudioPage,
})

const VALID_TIMELINE_ERAS = new Set([
  'patriarchs',
  'exodus',
  'judges',
  'united-kingdom',
  'divided-kingdom',
  'exile-return',
  'life-of-jesus',
  'early-church',
])

const bibleTimelineRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'timeline',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    era?:
      | 'patriarchs'
      | 'exodus'
      | 'judges'
      | 'united-kingdom'
      | 'divided-kingdom'
      | 'exile-return'
      | 'life-of-jesus'
      | 'early-church'
    q?: string
    mode?: 'keyword' | 'semantic'
    event?: string
  } => ({
    era:
      typeof search.era === 'string' && VALID_TIMELINE_ERAS.has(search.era)
        ? (search.era as
            | 'patriarchs'
            | 'exodus'
            | 'judges'
            | 'united-kingdom'
            | 'divided-kingdom'
            | 'exile-return'
            | 'life-of-jesus'
            | 'early-church')
        : undefined,
    q: typeof search.q === 'string' && search.q.trim() ? search.q : undefined,
    mode: search.mode === 'semantic' || search.mode === 'keyword' ? search.mode : undefined,
    event: typeof search.event === 'string' && search.event.trim() ? search.event.trim() : undefined,
  }),
  component: BibleTimelinePage,
})

const VALID_GRAPH_LAYERS = new Set(['person', 'event', 'location', 'group'])
const VALID_GRAPH_LAYOUTS = new Set(['web', 'timeline'])

const bibleGraphMapRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'graph',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    era?:
      | 'patriarchs'
      | 'exodus'
      | 'judges'
      | 'united-kingdom'
      | 'divided-kingdom'
      | 'exile-return'
      | 'life-of-jesus'
      | 'early-church'
    layout?: 'web' | 'timeline'
    testament?: 'OT' | 'NT'
    book?: string
    focus?: string
    pathTo?: string
    layers?: string
    isolate?: boolean
    depth?: 1 | 2
  } => {
    const rawLayers =
      typeof search.layers === 'string'
        ? search.layers
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter((s) => VALID_GRAPH_LAYERS.has(s))
        : []
    const uniqueLayers = Array.from(new Set(rawLayers))
    const layers =
      uniqueLayers.length > 0 && uniqueLayers.length < VALID_GRAPH_LAYERS.size
        ? uniqueLayers.join(',')
        : undefined
    const focus =
      typeof search.focus === 'string' && search.focus.trim() ? search.focus.trim() : undefined
    const pathTo =
      focus && typeof search.pathTo === 'string' && search.pathTo.trim()
        ? search.pathTo.trim()
        : undefined
    const isolate =
      focus &&
      (search.isolate === true || search.isolate === 'true' || search.isolate === '1')
        ? true
        : undefined
    const depth =
      isolate && (search.depth === 2 || search.depth === '2') ? 2 : undefined
    const layout =
      typeof search.layout === 'string' &&
      VALID_GRAPH_LAYOUTS.has(search.layout) &&
      search.layout !== 'web'
        ? (search.layout as 'timeline')
        : undefined
    const book =
      typeof search.book === 'string' && search.book.trim()
        ? search.book.trim().toUpperCase()
        : undefined
    const testament =
      !book && (search.testament === 'OT' || search.testament === 'NT')
        ? search.testament
        : undefined
    return {
      era:
        typeof search.era === 'string' && VALID_TIMELINE_ERAS.has(search.era)
          ? (search.era as
              | 'patriarchs'
              | 'exodus'
              | 'judges'
              | 'united-kingdom'
              | 'divided-kingdom'
              | 'exile-return'
              | 'life-of-jesus'
              | 'early-church')
          : undefined,
      layout,
      testament,
      book,
      focus,
      pathTo,
      layers,
      isolate,
      depth,
    }
  },
  component: BibleGraphMapPage,
})

const VALID_ATLAS_CATEGORIES = new Set([
  'city',
  'region',
  'landmark',
  'mountain',
  'water',
  'island',
  'other',
])

const bibleMapRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'map',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    era?:
      | 'patriarchs'
      | 'exodus'
      | 'judges'
      | 'united-kingdom'
      | 'divided-kingdom'
      | 'exile-return'
      | 'life-of-jesus'
      | 'early-church'
    testament?: 'OT' | 'NT'
    book?: string
    category?: 'city' | 'region' | 'landmark' | 'mountain' | 'water' | 'island' | 'other'
    place?: string
    person?: string
    event?: string
    modern?: boolean
    terrain?: boolean
  } => {
    const book =
      typeof search.book === 'string' && search.book.trim()
        ? search.book.trim().toUpperCase()
        : undefined
    const testament =
      !book && (search.testament === 'OT' || search.testament === 'NT')
        ? search.testament
        : undefined
    const category =
      typeof search.category === 'string' && VALID_ATLAS_CATEGORIES.has(search.category)
        ? (search.category as
            | 'city'
            | 'region'
            | 'landmark'
            | 'mountain'
            | 'water'
            | 'island'
            | 'other')
        : undefined
    const place =
      typeof search.place === 'string' && search.place.trim() ? search.place.trim() : undefined
    const person =
      typeof search.person === 'string' && search.person.trim() ? search.person.trim() : undefined
    const event =
      !person && typeof search.event === 'string' && search.event.trim()
        ? search.event.trim()
        : undefined
    const modern =
      search.modern === true || search.modern === 'true' || search.modern === '1'
        ? true
        : undefined
    const terrain =
      search.terrain === true || search.terrain === 'true' || search.terrain === '1'
        ? true
        : undefined
    return {
      era:
        typeof search.era === 'string' && VALID_TIMELINE_ERAS.has(search.era)
          ? (search.era as
              | 'patriarchs'
              | 'exodus'
              | 'judges'
              | 'united-kingdom'
              | 'divided-kingdom'
              | 'exile-return'
              | 'life-of-jesus'
              | 'early-church')
          : undefined,
      testament,
      book,
      category,
      place,
      person,
      event,
      modern,
      terrain,
    }
  },
  component: BibleMapPage,
})

const bibleGraphEntityRoute = createRoute({
  getParentRoute: () => bibleRoute,
  path: 'graph/$type/$id',
  component: BibleEntityPage,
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

const reflectArchiveRoute = createRoute({
  getParentRoute: () => reflectRoute,
  path: 'archive',
  component: ReflectArchivePage,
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

const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/auth',
  validateSearch: (
    search: Record<string, unknown>,
  ): { mode?: 'signin' | 'signup'; redirect?: string } => ({
    mode: search.mode === 'signin' || search.mode === 'signup' ? search.mode : undefined,
    redirect:
      typeof search.redirect === 'string' &&
      search.redirect.startsWith('/') &&
      !search.redirect.startsWith('//')
        ? search.redirect
        : undefined,
  }),
  component: AuthScreen,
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
  welcomeRoute,
  readRoute,
  bibleRoute.addChildren([
    bibleIndexRoute,
    bibleBrowseRoute,
    bibleHistoryRoute,
    bibleHighlightsRoute,
    bibleBookmarksRoute,
    bibleNotesRoute,
    bibleSearchRoute,
    bibleVerseImageRoute,
    bibleTimelineRoute,
    bibleGraphMapRoute,
    bibleMapRoute,
    bibleGraphEntityRoute,
  ]),
  reflectRoute.addChildren([reflectIndexRoute, reflectEditRoute, reflectArchiveRoute]),
  prayRoute.addChildren([prayIndexRoute, prayNewRoute, prayEditRoute, lordsPrayerRoute]),
  settingsRoute,
  copyrightRoute,
  privacyRoute,
  termsRoute,
  authRoute,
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
  defaultPendingComponent: () => <LoadingSpinner className="py-16" />,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
