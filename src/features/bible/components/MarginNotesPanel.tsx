import type React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ChapterFootnote } from 'free-use-bible-api'
import { BookOpen, Feather, Library, Loader2, PanelRightOpen } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDelayedBoolean } from '@/hooks/useDelayedBoolean'
import {
  getFootnoteMarkerMap,
  parseFootnoteSegments,
} from '@/features/bible/lib/footnoteRefs'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface MarginNotesEditorHandle {
  getDraft: () => string
  setExternalBody: (body: string) => void
}

export type MarginNotesTab = 'notes' | 'study'

interface MarginNotesPanelProps {
  passageKey: string
  passageTitle: string
  noteBody: string
  loading: boolean
  syncError: string | null
  footnotes?: ChapterFootnote[]
  loadingStudy?: boolean
  activeTab?: MarginNotesTab
  onTabChange?: (tab: MarginNotesTab) => void
  highlightedFootnoteId?: number | null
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
  footnotes: ChapterFootnote[]
  loadingStudy: boolean
  activeTab?: MarginNotesTab
  onTabChange?: (tab: MarginNotesTab) => void
  highlightedFootnoteId: number | null
  onNavigateToReference?: () => void
  onSave: (targetPassageKey: string, body: string) => Promise<void>
  onClose?: () => void
  editorHandleRef?: React.RefObject<MarginNotesEditorHandle | null>
  className?: string
}

function StudyFootnotesSection({
  passageTitle,
  footnotes,
  loading,
  highlightedFootnoteId,
  onNavigateToReference,
}: {
  passageTitle: string
  footnotes: ChapterFootnote[]
  loading: boolean
  highlightedFootnoteId: number | null
  onNavigateToReference?: () => void
}) {
  const headingId = useId()
  const listRef = useRef<HTMLUListElement | null>(null)
  const markers = getFootnoteMarkerMap(footnotes)

  useEffect(() => {
    if (highlightedFootnoteId == null || !listRef.current) return
    const target = listRef.current.querySelector<HTMLElement>(
      `[data-footnote-id="${highlightedFootnoteId}"]`,
    )
    target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [highlightedFootnoteId])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-5">
      <section aria-labelledby={headingId} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3
            id={headingId}
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Footnotes
          </h3>
          {footnotes.length > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
              {footnotes.length}
            </span>
          )}
        </div>

        {loading && footnotes.length === 0 ? (
          <LoadingSpinner label="Loading footnotes…" className="py-8" />
        ) : footnotes.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No footnotes in {passageTitle}.
          </p>
        ) : (
          <ul ref={listRef} className="divide-y divide-border/50">
            {footnotes.map((fn) => {
              const marker = markers.get(fn.noteId)
              const segments = parseFootnoteSegments(fn.text)
              const isHighlighted = highlightedFootnoteId === fn.noteId

              return (
                <li
                  key={fn.noteId}
                  data-footnote-id={fn.noteId}
                  className={cn(
                    'py-1.5 text-xs leading-snug text-foreground/90 transition-colors',
                    isHighlighted && '-mx-1.5 rounded bg-primary/10 px-1.5',
                  )}
                >
                  <span className="mr-1.5 inline-flex items-baseline gap-1 font-sans text-[11px] font-semibold text-primary tabular-nums">
                    {marker && <span>{marker}</span>}
                    <span className="text-muted-foreground">
                      {fn.reference ? `v.${fn.reference.verse}` : 'Note'}
                    </span>
                  </span>
                  {segments.map((seg, idx) =>
                    seg.kind === 'ref' ? (
                      <Link
                        key={idx}
                        to="/bible"
                        search={{ book: seg.bookId, chapter: seg.chapter }}
                        onClick={() => {
                          hapticTap()
                          onNavigateToReference?.()
                        }}
                        className="font-medium text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:decoration-primary"
                      >
                        {seg.text}
                      </Link>
                    ) : (
                      <span key={idx}>{seg.text}</span>
                    ),
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function MarginNotesEditor({
  passageKey,
  passageTitle,
  remoteBody,
  loading,
  syncError,
  footnotes,
  loadingStudy,
  activeTab: controlledTab,
  onTabChange,
  highlightedFootnoteId,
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
                {footnotes.length > 0 && (
                  <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[10px] font-semibold text-primary tabular-nums">
                    {footnotes.length}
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
            <StudyFootnotesSection
              passageTitle={passageTitle}
              footnotes={footnotes}
              loading={loadingStudy}
              highlightedFootnoteId={highlightedFootnoteId}
              onNavigateToReference={onNavigateToReference}
            />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

export function MarginNotesPanel({
  footnotes = [],
  loadingStudy = false,
  highlightedFootnoteId = null,
  ...props
}: MarginNotesPanelProps) {
  return (
    <MarginNotesEditor
      key={props.passageKey}
      {...props}
      footnotes={footnotes}
      loadingStudy={loadingStudy}
      highlightedFootnoteId={highlightedFootnoteId}
      remoteBody={props.noteBody}
    />
  )
}
