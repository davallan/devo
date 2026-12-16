import { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface MarginNotesPanelProps {
  passageKey: string
  passageTitle: string
  noteBody: string
  loading: boolean
  syncError: string | null
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onClose?: () => void
  className?: string
}

interface MarginNotesEditorProps {
  passageKey: string
  passageTitle: string
  remoteBody: string
  loading: boolean
  syncError: string | null
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onClose?: () => void
  className?: string
}

function MarginNotesEditor({
  passageKey,
  passageTitle,
  remoteBody,
  loading,
  syncError,
  onSave,
  onClose,
  className,
}: MarginNotesEditorProps) {
  const [draft, setDraft] = useState(remoteBody)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const draftRef = useRef(draft)
  const dirtyRef = useRef(false)
  const lastSavedRef = useRef(remoteBody)
  const debounceRef = useRef<number | null>(null)
  const onSaveRef = useRef(onSave)

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  // Sync external updates (initial Firestore load or appended verse quote) when not mid-edit
  useEffect(() => {
    if (remoteBody === lastSavedRef.current) return
    lastSavedRef.current = remoteBody
    if (dirtyRef.current) return
    draftRef.current = remoteBody
    const id = window.requestAnimationFrame(() => {
      setDraft(remoteBody)
    })
    return () => window.cancelAnimationFrame(id)
  }, [remoteBody])

  // Flush any pending unsaved edits when switching passages or unmounting
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      if (dirtyRef.current) {
        dirtyRef.current = false
        void onSaveRef.current(passageKey, draftRef.current)
      }
    }
  }, [passageKey])

  const persistDraft = async (nextBody: string) => {
    setSaveState('saving')
    try {
      await onSaveRef.current(passageKey, nextBody)
      lastSavedRef.current = nextBody.trim()
      dirtyRef.current = false
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }

  const handleChange = (nextBody: string) => {
    draftRef.current = nextBody
    dirtyRef.current = true
    setDraft(nextBody)
    setSaveState('saving')

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null
      void persistDraft(nextBody)
    }, 600)
  }

  return (
    <Card
      className={cn(
        '-mx-3 rounded-none border-x-0 shadow-none md:mx-0 md:flex md:h-full md:min-h-0 md:flex-col md:overflow-hidden md:rounded-xl md:border-x md:shadow-xs',
        className,
      )}
    >
      <CardContent className="p-0 md:flex md:min-h-0 md:flex-1 md:flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-semibold leading-tight">Margin Notes</h2>
            <p className="truncate text-xs text-muted-foreground">{passageTitle}</p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {loading || saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                {loading ? 'Loading' : 'Saving'}
              </span>
            ) : saveState === 'saved' ? (
              <span className="text-[11px] text-muted-foreground">Saved</span>
            ) : saveState === 'error' || syncError ? (
              <span role="alert" className="text-[11px] text-destructive">
                Sync error
              </span>
            ) : null}

            {onClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
                onClick={() => {
                  hapticTap()
                  onClose()
                }}
                aria-label="Close margin notes"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <MarkdownEditor
          value={draft}
          onChange={handleChange}
          fillHeight
          persistentToolbar
          placeholder={`Write margin notes for ${passageTitle}…`}
          className="min-h-[320px] rounded-none border-0 bg-transparent focus-within:ring-0 md:min-h-0 md:rounded-b-xl"
        />
      </CardContent>
    </Card>
  )
}

export function MarginNotesPanel(props: MarginNotesPanelProps) {
  return <MarginNotesEditor key={props.passageKey} {...props} remoteBody={props.noteBody} />
}
