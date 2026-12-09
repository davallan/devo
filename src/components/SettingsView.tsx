import { useState } from 'react'
import { ArrowLeft, LogOut, Monitor, Moon, RotateCcw, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { READING_PLANS, type ReadingPlan } from '@/data/readingPlan'
import { TIMER_GOAL_OPTIONS, type DailyTimers } from '@/hooks/useDailyTimers'
import type {
  ColorTheme,
  ReadingFontFamily,
  ReadingFontSize,
  ReadingLineSpacing,
  ReadingSettings,
} from '@/hooks/useReadingSettings'
import { getStoredEsvApiKey, persistEsvApiKey } from '@/lib/esv'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface SettingsViewProps {
  onBack: () => void
  planId: ReadingPlan['id']
  onChangePlan: (planId: ReadingPlan['id']) => void
  theme: 'light' | 'dark' | 'system'
  onChangeTheme: (theme: 'light' | 'dark' | 'system') => void
  readingSettings: ReadingSettings
  onChangeReadingSettings: (patch: Partial<ReadingSettings>) => void
  dailyTimers: DailyTimers
  timerGoalMinutes: number
  onChangeTimerGoalMinutes: (minutes: number) => void
  goalSeconds: number
  onResetTimers: () => Promise<void> | void
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function SettingsView({
  onBack,
  planId,
  onChangePlan,
  theme,
  onChangeTheme,
  readingSettings,
  onChangeReadingSettings,
  dailyTimers,
  timerGoalMinutes,
  onChangeTimerGoalMinutes,
  goalSeconds,
  onResetTimers,
}: SettingsViewProps) {
  const { user, isFirebaseConfigured, signOut } = useAuth()
  const [esvKey, setEsvKey] = useState(() => getStoredEsvApiKey())
  const [savedNotice, setSavedNotice] = useState(false)

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault()
    await persistEsvApiKey(esvKey, user?.uid)
    hapticSuccess()
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2000)
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            hapticTap()
            onBack()
          }}
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="font-serif text-xl font-semibold tracking-tight">Settings</h1>
          <p className="text-xs text-muted-foreground">Customize reading, daily timers, and sync</p>
        </div>
      </div>

      {/* Group 1: Reading Schedule */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Reading Schedule</CardTitle>
          <CardDescription>Choose your daily Bible reading plan.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {READING_PLANS.map((plan) => (
            <button
              key={plan.id}
              type="button"
              onClick={() => {
                hapticTap()
                onChangePlan(plan.id)
              }}
              className={cn(
                'w-full rounded-lg border p-3 text-left transition-colors cursor-pointer',
                planId === plan.id
                  ? 'border-primary bg-primary/5'
                  : 'hover:bg-accent/50',
              )}
            >
              <div className="text-sm font-medium">{plan.name}</div>
              <div className="text-xs text-muted-foreground">{plan.description}</div>
            </button>
          ))}
        </CardContent>
      </Card>

      {/* Group 2: Appearance (Theme + Passage Settings) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Appearance</CardTitle>
          <CardDescription>Color scheme and scripture passage typography.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 divide-y divide-border">
          {/* Color Scheme */}
          <div className="space-y-4 pb-5">
            <div className="space-y-2">
              <span className="text-sm font-medium">Theme</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <Button
                    key={id}
                    type="button"
                    variant={theme === id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      onChangeTheme(id)
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium">Color Palette</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(
                  [
                    { id: 'parchment', label: 'Parchment', bg: '#FAF8F5', accent: '#7C5338' },
                    { id: 'sepia', label: 'Sepia', bg: '#F4ECD8', accent: '#6B4423' },
                    { id: 'sage', label: 'Sage', bg: '#F4F7F4', accent: '#3B6248' },
                    { id: 'slate', label: 'Slate', bg: '#F5F7FA', accent: '#36537A' },
                    { id: 'midnight', label: 'Midnight', bg: '#000000', accent: '#9BB5E0' },
                  ] as const
                ).map(({ id, label, bg, accent }: { id: ColorTheme; label: string; bg: string; accent: string }) => {
                  const selected = readingSettings.colorTheme === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        hapticTap()
                        onChangeReadingSettings({ colorTheme: id })
                      }}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                        selected
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'hover:bg-accent/50 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span
                        className="flex h-4 w-4 shrink-0 overflow-hidden rounded-full border border-black/15"
                        aria-hidden="true"
                      >
                        <span className="h-full w-1/2" style={{ backgroundColor: bg }} />
                        <span className="h-full w-1/2" style={{ backgroundColor: accent }} />
                      </span>
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Passage Typography & Display */}
          <div className="space-y-4 pt-5">
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Reading Font</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    {
                      id: 'serif',
                      label: 'Classic Serif',
                      previewFont: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
                    },
                    {
                      id: 'modern-serif',
                      label: 'Modern Serif',
                      previewFont: '"Literata", "Charter", Cambria, Georgia, serif',
                    },
                    {
                      id: 'sans',
                      label: 'Clean Sans',
                      previewFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    },
                    {
                      id: 'mono',
                      label: 'Monospace',
                      previewFont: 'ui-monospace, "SF Mono", Menlo, monospace',
                    },
                  ] as const
                ).map(
                  ({
                    id,
                    label,
                    previewFont,
                  }: {
                    id: ReadingFontFamily
                    label: string
                    previewFont: string
                  }) => {
                    const selected = readingSettings.fontFamily === id
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          hapticTap()
                          onChangeReadingSettings({ fontFamily: id })
                        }}
                        className={cn(
                          'flex flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 text-center transition-colors cursor-pointer',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'hover:bg-accent/50 text-foreground',
                        )}
                      >
                        <span className="text-sm font-semibold leading-tight" style={{ fontFamily: previewFont }}>
                          Aa
                        </span>
                        <span className="text-[11px] leading-tight opacity-90">{label}</span>
                      </button>
                    )
                  },
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Font Size</span>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'sm', label: 'Small' },
                    { id: 'base', label: 'Medium' },
                    { id: 'lg', label: 'Large' },
                    { id: 'xl', label: 'XL' },
                  ] as const
                ).map(({ id, label }: { id: ReadingFontSize; label: string }) => (
                  <Button
                    key={id}
                    type="button"
                    variant={readingSettings.fontSize === id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      onChangeReadingSettings({ fontSize: id })
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-sm font-medium">Line Spacing</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'compact', label: 'Compact' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'relaxed', label: 'Relaxed' },
                  ] as const
                ).map(({ id, label }: { id: ReadingLineSpacing; label: string }) => (
                  <Button
                    key={id}
                    type="button"
                    variant={readingSettings.lineSpacing === id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      onChangeReadingSettings({ lineSpacing: id })
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 cursor-pointer">
                <span className="text-sm">Show Verse Numbers</span>
                <Checkbox
                  checked={readingSettings.showVerseNumbers}
                  onCheckedChange={(checked) => {
                    hapticTap()
                    onChangeReadingSettings({ showVerseNumbers: Boolean(checked) })
                  }}
                />
              </label>

              <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 cursor-pointer">
                <div>
                  <span className="text-sm">Red Letters</span>
                  <p className="text-[11px] text-muted-foreground">
                    Highlights Words of Christ when present in passage markup
                  </p>
                </div>
                <Checkbox
                  checked={readingSettings.redLetters}
                  onCheckedChange={(checked) => {
                    hapticTap()
                    onChangeReadingSettings({ redLetters: Boolean(checked) })
                  }}
                />
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Group 3: Daily Practice & Timers */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daily Practice</CardTitle>
          <CardDescription>Configure your daily goal length and track tab timers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Daily Goal Length</span>
            <div className="grid grid-cols-4 gap-2">
              {TIMER_GOAL_OPTIONS.map((mins) => (
                <Button
                  key={mins}
                  type="button"
                  variant={timerGoalMinutes === mins ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    onChangeTimerGoalMinutes(mins)
                  }}
                >
                  {mins} min
                </Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                { id: 'read', label: 'Read' },
                { id: 'pray', label: 'Pray' },
                { id: 'reflect', label: 'Reflect' },
              ] as const
            ).map(({ id, label }) => (
              <div key={id} className="rounded-lg border px-2 py-2.5">
                <p className="text-[11px] text-muted-foreground">{label}</p>
                <p className="text-xs font-medium tabular-nums">
                  {formatTimer(dailyTimers[id])} / {formatTimer(goalSeconds)}
                </p>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticSuccess()
                void onResetTimers()
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Today’s Timers
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Group 4: Account & API */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Account &amp; API</CardTitle>
          <CardDescription>Manage your ESV API token and cloud sync account.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 divide-y divide-border">
          <form onSubmit={handleSaveKey} className="space-y-2 pb-5">
            <label className="text-sm font-medium" htmlFor="esv-key-input">
              ESV API Token
            </label>
            <div className="flex gap-2">
              <Input
                id="esv-key-input"
                type="password"
                placeholder="Paste token from api.esv.org"
                value={esvKey}
                onChange={(e) => setEsvKey(e.target.value)}
              />
              <Button type="submit" variant="secondary">
                {savedNotice ? 'Saved' : 'Save'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Free tokens are available at{' '}
              <a
                href="https://api.esv.org/account/create-application/"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                api.esv.org
              </a>
              .
            </p>
          </form>

          <div className="pt-5">
            {isFirebaseConfigured && user ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Signed in as</p>
                  <p className="truncate text-sm font-medium">{user.email ?? 'User'}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    void signOut()
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Running in local-only mode. Add your Firebase keys to <code className="text-[11px]">.env</code> to enable cloud sync and authentication.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
