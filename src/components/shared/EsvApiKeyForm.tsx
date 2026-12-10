import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/auth-context'
import { getStoredEsvApiKey, persistEsvApiKey } from '@/features/bible/lib/esvApi'
import { hapticSuccess } from '@/lib/haptics'

interface EsvApiKeyFormProps {
  variant: 'empty-state' | 'settings'
  isInvalid?: boolean
  onSaved?: () => void
}

export function EsvApiKeyForm({ variant, isInvalid = false, onSaved }: EsvApiKeyFormProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [apiKeyInput, setApiKeyInput] = useState(() =>
    variant === 'settings' ? getStoredEsvApiKey() : '',
  )
  const [savedNotice, setSavedNotice] = useState(false)
  const noticeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current)
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = apiKeyInput.trim()
    if (variant === 'empty-state' && !trimmed) return

    await persistEsvApiKey(trimmed, user?.uid)
    hapticSuccess()

    if (variant === 'empty-state') {
      setApiKeyInput('')
    } else {
      setSavedNotice(true)
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current)
      noticeTimerRef.current = window.setTimeout(() => setSavedNotice(false), 2000)
    }

    await queryClient.invalidateQueries({ queryKey: ['esv-passage'] })
    onSaved?.()
  }

  if (variant === 'empty-state') {
    return (
      <div className="mx-auto max-w-md space-y-4 py-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <KeyRound className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold">
            {isInvalid ? 'Invalid ESV API Token' : 'ESV API Token Required'}
          </h3>
          <p className="text-sm text-muted-foreground">
            Passages are loaded from{' '}
            <a
              href="https://api.esv.org/account/create-application/"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary underline underline-offset-4"
            >
              api.esv.org
            </a>
            . Create a free token and paste it below (or set <code className="text-xs">VITE_ESV_API_KEY</code>).
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            type="password"
            placeholder={getStoredEsvApiKey() ? 'Enter new ESV token…' : 'Paste ESV API token…'}
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
          />
          <Button type="submit">Save</Button>
        </form>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5 pb-5">
      <label className="block text-sm font-medium leading-none" htmlFor="esv-key-input">
        ESV API Token
      </label>
      <div className="flex gap-2">
        <Input
          id="esv-key-input"
          type="password"
          placeholder="Paste token from api.esv.org"
          value={apiKeyInput}
          onChange={(e) => setApiKeyInput(e.target.value)}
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
  )
}
