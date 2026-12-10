import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { BookOpen, HeartHandshake, Loader2, NotebookPen, Settings } from 'lucide-react'
import { AuthScreen } from '@/components/AuthScreen'
import { BibleReader } from '@/components/BibleReader'
import { DevoLogo } from '@/components/DevoLogo'
import { LordsPrayerView } from '@/components/LordsPrayerView'
import { PrayerList } from '@/components/PrayerList'
import { ReflectJournal } from '@/components/ReflectJournal'
import { SettingsView } from '@/components/SettingsView'
import { Button } from '@/components/ui/button'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { formatDateKey } from '@/data/readingPlan'
import { useDailyTimers, type TimerTab } from '@/hooks/useDailyTimers'
import { rebuildDayReadingsCache } from '@/hooks/useDayReadings'
import { useReadingProgress } from '@/hooks/useReadingProgress'
import { useReadingSettings } from '@/hooks/useReadingSettings'
import { getLocalEsvApiKey, setStoredEsvApiKey } from '@/lib/esv'
import { db } from '@/lib/firebase'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type Tab = 'read' | 'pray' | 'reflect' | 'settings' | 'lords-prayer'
type ThemeMode = 'light' | 'dark' | 'system'

const queryClient = new QueryClient()

function DevoShell() {
  const { user, loading, isFirebaseConfigured } = useAuth()
  const [activeTab, setActiveTab] = useState<Tab>('read')
  const [lastContentTab, setLastContentTab] = useState<TimerTab>('read')
  const { planId, setPlanId } = useReadingProgress(formatDateKey(new Date()))
  const { settings: readingSettings, updateSettings: updateReadingSettings } = useReadingSettings()
  const isTimerTab = activeTab !== 'settings'
  const effectiveTimerTab: TimerTab =
    activeTab === 'lords-prayer' ? 'pray' : activeTab === 'settings' ? lastContentTab : activeTab
  const {
    timers: dailyTimers,
    timerGoalMinutes,
    setTimerGoalMinutes,
    goalSeconds,
    resetTodayTimers,
  } = useDailyTimers(
    effectiveTimerTab,
    isTimerTab && !loading && (!isFirebaseConfigured || Boolean(user)),
  )
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'system'
    const saved = window.localStorage.getItem('devo:theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })

  useEffect(() => {
    window.localStorage.setItem('devo:theme', theme)
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches)
      root.classList.toggle('dark', isDark)
    }

    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  useEffect(() => {
    if (!db || !user) return
    const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences')
    const unsub = onSnapshot(
      prefRef,
      (snap) => {
        if (!snap.exists()) return
        const data = snap.data()
        const remoteTheme = data.theme
        if (remoteTheme === 'light' || remoteTheme === 'dark' || remoteTheme === 'system') {
          setTheme(remoteTheme)
        }
        if (typeof data.esvApiKey === 'string' && data.esvApiKey.trim()) {
          setStoredEsvApiKey(data.esvApiKey)
          void queryClient.invalidateQueries({ queryKey: ['esv-passage'] })
        } else {
          const localKey = getLocalEsvApiKey()
          if (localKey) {
            void setDoc(
              prefRef,
              { esvApiKey: localKey, updatedAt: serverTimestamp() },
              { merge: true },
            )
          }
        }
      },
      (err) => {
        console.error('Failed to sync user preferences:', err)
      },
    )
    return unsub
  }, [user])

  const handleChangeTheme = (nextTheme: ThemeMode) => {
    setTheme(nextTheme)
    if (db && user) {
      void setDoc(
        doc(db, 'users', user.uid, 'settings', 'preferences'),
        { theme: nextTheme, updatedAt: serverTimestamp() },
        { merge: true },
      ).catch((err) => {
        console.error('Failed to persist theme:', err)
      })
    }
  }

  useEffect(() => {
    const root = document.documentElement
    if (readingSettings.colorTheme === 'parchment') {
      delete root.dataset.colorTheme
    } else {
      root.dataset.colorTheme = readingSettings.colorTheme
    }
  }, [readingSettings.colorTheme])

  useEffect(() => {
    document.documentElement.dataset.readingFont = readingSettings.fontFamily
  }, [readingSettings.fontFamily])

  useEffect(() => {
    if (loading || (isFirebaseConfigured && !user)) return
    rebuildDayReadingsCache(queryClient, new Date(), planId)
  }, [loading, isFirebaseConfigured, user, planId])

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  if (isFirebaseConfigured && !user) {
    return <AuthScreen />
  }

  const switchTab = (tab: Tab) => {
    if (tab !== activeTab) {
      hapticTap()
      if (tab === 'lords-prayer') {
        setLastContentTab('pray')
      } else if (tab !== 'settings') {
        setLastContentTab(tab)
      }
      setActiveTab(tab)
      window.scrollTo({ top: 0 })
    }
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <DevoLogo className="h-7 w-7 text-primary" />
            <span className="font-serif text-lg font-semibold tracking-tight">Devo</span>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 rounded-lg bg-muted p-1 sm:flex">
            <button
              type="button"
              onClick={() => switchTab('read')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors cursor-pointer',
                activeTab === 'read'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Read
            </button>
            <button
              type="button"
              onClick={() => switchTab('reflect')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors cursor-pointer',
                activeTab === 'reflect'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <NotebookPen className="h-3.5 w-3.5" />
              Reflect
            </button>
            <button
              type="button"
              onClick={() => switchTab('pray')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors cursor-pointer',
                activeTab === 'pray' || activeTab === 'lords-prayer'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              Pray
            </button>
          </nav>

          <Button
            variant={activeTab === 'settings' ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => switchTab(activeTab === 'settings' ? lastContentTab : 'settings')}
            aria-label="Open settings"
          >
            <Settings className="h-5 w-5" />
          </Button>
        </div>
        {/* Subtle daily tab timer progress bar along header bottom border */}
        {isTimerTab && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
            aria-hidden="true"
          >
            <div
              className={cn(
                'h-full transition-[width] duration-1000 ease-linear',
                dailyTimers[effectiveTimerTab] >= goalSeconds ? 'bg-primary' : 'bg-primary/60',
              )}
              style={{
                width: `${Math.min(100, (dailyTimers[effectiveTimerTab] / goalSeconds) * 100)}%`,
              }}
            />
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        className={cn(
          'mx-auto w-full max-w-2xl flex-1 px-3 pt-4 sm:px-4 sm:py-5 sm:pb-10',
          activeTab === 'read'
            ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]'
            : 'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]',
        )}
      >
        <div key={activeTab} className="animate-tab-enter">
          {activeTab === 'read' ? (
            <BibleReader readingSettings={readingSettings} />
          ) : activeTab === 'pray' ? (
            <PrayerList
              onOpenLordsPrayer={() => switchTab('lords-prayer')}
              viewMode={readingSettings.prayerViewMode}
              onChangeViewMode={(prayerViewMode) => void updateReadingSettings({ prayerViewMode })}
            />
          ) : activeTab === 'lords-prayer' ? (
            <LordsPrayerView
              onBack={() => switchTab('pray')}
              viewMode={readingSettings.prayerViewMode}
              onChangeViewMode={(prayerViewMode) => void updateReadingSettings({ prayerViewMode })}
            />
          ) : activeTab === 'reflect' ? (
            <ReflectJournal />
          ) : (
            <SettingsView
              onBack={() => switchTab(lastContentTab)}
              planId={planId}
              onChangePlan={setPlanId}
              theme={theme}
              onChangeTheme={handleChangeTheme}
              readingSettings={readingSettings}
              onChangeReadingSettings={updateReadingSettings}
              dailyTimers={dailyTimers}
              timerGoalMinutes={timerGoalMinutes}
              onChangeTimerGoalMinutes={setTimerGoalMinutes}
              goalSeconds={goalSeconds}
              onResetTimers={resetTodayTimers}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (standalone PWA feel) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 backdrop-blur-md pb-safe sm:hidden">
        <div className="mx-auto grid h-14 max-w-md grid-cols-3">
          <button
            type="button"
            onClick={() => switchTab('read')}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'read' ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            <BookOpen className="h-5 w-5" />
            <span>Read</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('reflect')}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'reflect' ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            <NotebookPen className="h-5 w-5" />
            <span>Reflect</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('pray')}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'pray' || activeTab === 'lords-prayer' ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            <HeartHandshake className="h-5 w-5" />
            <span>Pray</span>
          </button>
        </div>
      </nav>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DevoShell />
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
