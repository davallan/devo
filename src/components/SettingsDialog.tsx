import { useState } from 'react'
import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { READING_PLANS, type ReadingPlan } from '@/data/readingPlan'
import type {
  ReadingFontSize,
  ReadingLineSpacing,
  ReadingSettings,
} from '@/hooks/useReadingSettings'
import { getStoredEsvApiKey, setStoredEsvApiKey } from '@/lib/esv'
import { cn } from '@/lib/utils'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planId: ReadingPlan['id']
  onChangePlan: (planId: ReadingPlan['id']) => void
  theme: 'light' | 'dark' | 'system'
  onChangeTheme: (theme: 'light' | 'dark' | 'system') => void
  readingSettings: ReadingSettings
  onChangeReadingSettings: (patch: Partial<ReadingSettings>) => void
}

export function SettingsDialog({
  open,
  onOpenChange,
  planId,
  onChangePlan,
  theme,
  onChangeTheme,
  readingSettings,
  onChangeReadingSettings,
}: SettingsDialogProps) {
  const { user, isFirebaseConfigured, signOut } = useAuth()
  const [esvKey, setEsvKey] = useState(() => getStoredEsvApiKey())
  const [savedNotice, setSavedNotice] = useState(false)

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault()
    setStoredEsvApiKey(esvKey)
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2000)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Reading plan, ESV API token, and appearance.</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* Reading Plan */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Reading Schedule</label>
            <div className="space-y-2">
              {READING_PLANS.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => onChangePlan(plan.id)}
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
            </div>
          </div>

          {/* Reading Settings */}
          <div className="space-y-3">
            <label className="text-sm font-medium">Reading Settings</label>

            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Font Size</span>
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
                    onClick={() => onChangeReadingSettings({ fontSize: id })}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Line Spacing</span>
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
                    onClick={() => onChangeReadingSettings({ lineSpacing: id })}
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
                  onCheckedChange={(checked) =>
                    onChangeReadingSettings({ showVerseNumbers: Boolean(checked) })
                  }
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
                  onCheckedChange={(checked) =>
                    onChangeReadingSettings({ redLetters: Boolean(checked) })
                  }
                />
              </label>
            </div>
          </div>

          {/* Theme */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Appearance</label>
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
                  onClick={() => onChangeTheme(id)}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Button>
              ))}
            </div>
          </div>

          {/* ESV API Key */}
          <form onSubmit={handleSaveKey} className="space-y-2">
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

          {/* Account / Sync */}
          <div className="border-t pt-4">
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
                    onOpenChange(false)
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
        </div>
      </DialogContent>
    </Dialog>
  )
}
