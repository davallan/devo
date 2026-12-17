import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { BookOpen, Feather, Library, Loader2, PanelRightOpen } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  type BibleStudyData,
  BibleStudyPanel,
} from '@/features/bible/components/BibleStudyPanel'
import { useDelayedBoolean } from '@/hooks/useDelayedBoolean'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface MarginNotesEditorHandle {
  getDraft: () => string
  setExternalBody: (body: string) => void
}

export type MarginNotesTab = 'notes' | 'study'

const EMPTY_STUDY_DATA: BibleStudyData = {
  footnotes: [],
  loadingChapter: false,
  highlightedFootnoteId: null,
  crossRefs: [],
  loadingCrossRefs: false,
  crossRefsError: false,
  entities: null,
  loadingEntities: false,
  entitiesError: false,
}

interface MarginNotesPanelProps {
  passageKey: string
  passageTitle: string
  noteBody: string
  loading: boolean
  syncError: string | null
  studyData?: BibleStudyData
  activeTab?: MarginNotesTab
  onTabChange?: (tab: MarginNotesTab) => void
  onNavigateToReference?: () => void
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onClose?: () => void
  editorHandleRef?: React.RefObject<MarginNotesEditorHandle | null>
  className?: string
}

interface MarginNotesEditorProps {
  passageKey: string
  passageTitle: string
  remoteBody: string
  loading: boolean
  syncError: string | null
  studyData: BibleStudyData
  activeTab?: MarginNotesTab
  onTabChange?: (tab: MarginNotesTab) => void
  onNavigateToReference?: () => void
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onClose?: () => void
  editorHandleRef?: React.RefObject<MarginNotesEditorHandle | null>
  className?: string
}

function MarginNotesEditor({
  passageKey,
  passageTitle,
  remoteBody,
  loading,
  syncError,
  studyData,
  activeTab: controlledTab,
  onTabChange,
  onNavigateToReference,
  onSave,
  onClose,
  editorHandleRef,
  className,
}: MarginNotesEditorProps) {
  const [internalTab, setInternalTab] = useState<MarginNotesTab>('notes')
  const activeTab = controlledTab ?? internalTab
  const selectTab = (nextTab: MarginNotesTab) => {
    setInternalTab(nextTab)
    onTabChange?.(nextTab)
  }
  const [draft, setDraft] = useState(remoteBody)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const showHeaderLoading = useDelayedBoolean(loading)

  const draftRef = useRef(draft)
  const dirtyRef = useRef(false)
  const mountedRef = useRef(true)
  const editVersionRef = useRef(0)
  const lastSavedRef = useRef(remoteBody)
  const debounceRef = useRef<number | null>(null)
  const onSaveRef = useRef(onSave)
  const onTabChangeRef = useRef(onTabChange)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  useEffect(() => {
    onTabChangeRef.current = onTabChange
  }, [onTabChange])

  useEffect(() => {
    if (!editorHandleRef) return
    editorHandleRef.current = {
      getDraft: () => draftRef.current,
      setExternalBody: (nextBody: string) => {
        if (debounceRef.current !== null) {
          window.clearTimeout(debounceRef.current)
          debounceRef.current = null
        }
        editVersionRef.current += 1
        dirtyRef.current = false
        lastSavedRef.current = nextBody.trim()
        draftRef.current = nextBody
        setDraft(nextBody)
        setSaveState('saved')
        setInternalTab('notes')
        onTabChangeRef.current?.('notes')
      },
    }
    return () => {
      editorHandleRef.current = null
    }
  }, [editorHandleRef])

  // Sync external updates (initial Firestore load or appended verse quote) when not mid-edit
  useEffect(() => {
    if (remoteBody === lastSavedRef.current) return
    lastSavedRef.current = remoteBody
    if (dirtyRef.current) return
    draftRef.current = remoteBody
    const id = window.requestAnimationFrame(() => {
      if (dirtyRef.current) return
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
        void onSaveRef.current(passageKey, draftRef.current).catch((err) => {
          console.error('Failed to flush margin note:', err)
        })
      }
    }
  }, [passageKey])

  const persistDraft = async (nextBody: string, version: number) => {
    setSaveState('saving')
    try {
      await onSaveRef.current(passageKey, nextBody)
      if (!mountedRef.current || editVersionRef.current !== version) return
      lastSavedRef.current = nextBody.trim()
      dirtyRef.current = false
      setSaveState('saved')
    } catch {
      if (!mountedRef.current || editVersionRef.current !== version) return
      setSaveState('error')
    }
  }

  const handleChange = (nextBody: string) => {
    const version = ++editVersionRef.current
    draftRef.current = nextBody
    dirtyRef.current = true
    setDraft(nextBody)
    setSaveState('saving')

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null
      void persistDraft(nextBody, version)
    }, 600)
  }

  return (
    <Card
      className={cn(
        '-mx-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-x-0 shadow-none md:mx-0 md:h-full md:rounded-xl md:border-x md:shadow-xs',
        className,
      )}
    >
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Feather className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-semibold leading-tight">Margin Notes</h2>
              <p className="truncate text-xs text-muted-foreground">{passageTitle}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {showHeaderLoading || saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                {showHeaderLoading ? 'Loading' : 'Saving'}
              </span>
            ) : saveState === 'saved' && activeTab === 'notes' ? (
              <span className="text-[11px] text-muted-foreground">Saved</span>
            ) : saveState === 'error' || syncError ? (
              <span role="alert" className="text-[11px] text-destructive">
                Sync error
              </span>
            ) : null}

            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
            >
              <Link
                to="/bible/notes"
                onClick={() => hapticTap()}
                aria-label="Browse all margin notes"
                title="All margin notes"
              >
                <Library className="h-4 w-4" />
              </Link>
            </Button>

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
                <PanelRightOpen className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value === 'notes' || value === 'study') {
              hapticTap()
              selectTab(value)
            }
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="shrink-0 border-b px-4 py-2 md:px-5">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="notes">
                <Feather className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Notes</span>
              </TabsTrigger>
              <TabsTrigger value="study">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Study</span>
                {studyData.footnotes.length > 0 && (
                  <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[10px] font-semibold text-primary tabular-nums">
                    {studyData.footnotes.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent
            value="notes"
            forceMount
            className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex data-[state=inactive]:hidden"
          >
            {loading ? (
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <LoadingSpinner label="Loading margin notes…" className="py-10" />
              </div>
            ) : (
              <MarkdownEditor
                value={draft}
                onChange={handleChange}
                fillHeight
                overflowFadeClassName="from-card via-card/85"
                placeholder={`Write margin notes for ${passageTitle}…`}
                className="min-h-0 flex-1 rounded-none border-0 bg-transparent focus-within:ring-0 md:rounded-b-xl"
              />
            )}
          </TabsContent>

          <TabsContent
            value="study"
            className="mt-0 min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex"
          >
            <BibleStudyPanel
              passageTitle={passageTitle}
              studyData={studyData}
              onNavigateToReference={onNavigateToReference}
            />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

export function MarginNotesPanel({
  studyData = EMPTY_STUDY_DATA,
  ...props
}: MarginNotesPanelProps) {
  return (
    <MarginNotesEditor
      key={props.passageKey}
      {...props}
      studyData={studyData}
      remoteBody={props.noteBody}
    />
  )
}
