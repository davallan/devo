import { useState } from 'react'
import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { getStoredEsvApiKey, setStoredEsvApiKey } from '@/lib/esv'
import { cn } from '@/lib/utils'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planId: ReadingPlan['id']
  onChangePlan: (planId: ReadingPlan['id']) => void
  theme: 'light' | 'dark' | 'system'
  onChangeTheme: (theme: 'light' | 'dark' | 'system') => void
}

export function SettingsDialog({
  open,
  onOpenChange,
  planId,
  onChangePlan,
  theme,
  onChangeTheme,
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
