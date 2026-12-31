import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { defaultFilter } from 'cmdk'
import {
  Archive,
  ArrowRight,
  Asterisk,
  AudioWaveform,
  Bookmark,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Command as CommandIcon,
  Feather,
  GitBranch,
  Hash,
  HeartHandshake,
  Highlighter,
  History,
  Library,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  NotebookPen,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  SearchSparkles,
  Settings,
  Sparkles,
  Square,
  Sun,
  Sunrise,
  Type,
  X,
} from 'lucide-react'
import { ColorPaletteSwatch } from '@/components/shared/PreferenceControls'
import { Button } from '@/components/ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command'
import { useActiveDate } from '@/contexts/active-date-context'
import { useAuth } from '@/contexts/auth-context'
import {
  usePassageAudio,
  usePassageAudioProgress,
} from '@/contexts/passage-audio-context'
import {
  COLOR_PALETTE_LABELS,
  type ColorTheme,
  usePreferences,
} from '@/contexts/preferences-context'
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { AudioScrubberBar } from '@/features/bible/components/AudioScrubberBar'
import { parseBibleReferenceQuery } from '@/features/bible/data/bibleBooks'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { useReadingProgress } from '@/features/bible/hooks/useReadingProgress'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { useSemanticPaletteSearchQuery } from '@/features/bible/hooks/useSemanticPaletteSearch'
import {
  formatEventStartDate,
  searchBibleGraphDirectory,
} from '@/features/bible/lib/theographicApi'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { useDisableMobileBackNav } from '@/hooks/useDisableMobileBackNav'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { checkForAppUpdate } from '@/lib/pwaUpdate'
import { cn } from '@/lib/utils'

const QUICK_COLOR_THEMES: readonly ColorTheme[] = [
  'parchment',
  'sepia',
  'sage',
  'slate',
  'midnight',
  'random',
]

interface CommandPaletteAudioWidgetProps {
  onEnterAmbient: () => void
}

function CommandPaletteAudioWidget({ onEnterAmbient }: CommandPaletteAudioWidgetProps) {
  const {
    isOpen,
    tracks,
    activeTrackIndex,
    activeTrack,
    activeReaderLabel,
    isPlaying,
    isLoading,
    error,
    togglePlayPause,
    seek,
    skipBy,
    prevTrack,
    nextTrack,
    retry,
    close,
  } = usePassageAudio()
  const { currentTime, duration } = usePassageAudioProgress()

  if (!isOpen || !activeTrack) return null

  const trackKey = `${activeTrack.bookId}:${activeTrack.chapterNumber}`
  const hasMultipleTracks = tracks.length > 1
  const canPrev = activeTrackIndex > 0
  const canNext = activeTrackIndex < tracks.length - 1
  const metaText = hasMultipleTracks
    ? `${activeTrackIndex + 1}/${tracks.length}`
    : activeReaderLabel

  return (
    <div
      role="region"
      aria-label="Audio playback"
      className="mb-1.5 rounded-xl border border-border/80 bg-muted/45 px-2.5 py-2"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              isPlaying ? 'animate-pulse bg-primary' : 'bg-muted-foreground/45',
            )}
          />
          <span className="truncate font-serif text-xs font-semibold text-foreground">
            {activeTrack.label}
          </span>
          {metaText && (
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              · {metaText}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {hasMultipleTracks && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground sm:h-7 sm:w-7"
                disabled={!canPrev}
                onClick={() => {
                  hapticTap()
                  prevTrack()
                }}
                aria-label="Previous chapter"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground sm:h-7 sm:w-7"
                disabled={!canNext}
                onClick={() => {
                  hapticTap()
                  nextTrack()
                }}
                aria-label="Next chapter"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground sm:h-7 sm:w-7"
            onClick={onEnterAmbient}
            aria-label="Enter ambient listening mode"
            title="Ambient mode"
          >
            <AudioWaveform className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground sm:h-7 sm:w-7"
            onClick={() => {
              hapticTap()
              close()
            }}
            aria-label="Stop audio playback"
            title="Close audio"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="default"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full sm:h-8 sm:w-8"
          onClick={() => {
            hapticTap()
            togglePlayPause()
          }}
          aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause audio' : 'Play audio'}
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5 translate-x-[1px]" />
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground sm:h-7 sm:w-7"
          onClick={() => {
            hapticTap()
            skipBy(-15)
          }}
          aria-label="Rewind 15 seconds"
          title="Rewind 15s"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>

        <AudioScrubberBar
          trackKey={trackKey}
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          ariaLabel="Seek audio"
          onSeek={seek}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-destructive/10 px-2 py-1 text-xs text-destructive"
        >
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={() => {
              hapticTap()
              retry()
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium underline underline-offset-2"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
    </div>
  )
}

interface CommandSubGroupProps {
  nested: boolean
  children: React.ReactNode
}

function CommandSubGroup({ nested, children }: CommandSubGroupProps) {
  if (!nested) return <>{children}</>
  return <div className="mb-1 ml-[17.5px] border-l border-border/75 pl-2.5">{children}</div>
}

interface TodayReadingSubItemsProps {
  dateKey: string
  nested: boolean
  itemClassName?: string
  onSelectPassage: (passageId: string) => void
}

function TodayReadingSubItems({
  dateKey,
  nested,
  itemClassName,
  onSelectPassage,
}: TodayReadingSubItemsProps) {
  const { readingSettings } = usePreferences()
  const { completedIds } = useReadingProgress(dateKey)

  const passages = useMemo(() => {
    const daily = getDailyReading(parseDateKey(dateKey), {
      showOt: readingSettings.showOt,
      showWisdom: readingSettings.showWisdom,
      showNt: readingSettings.showNt,
      customReadingPlan: readingSettings.customReadingPlan,
    })
    return readingSettings.showSpurgeonDevotional
      ? [
          ...daily.passages,
          {
            id: 'spurgeon-devotional',
            label: 'Devotional',
            reference: 'Morning & Evening',
          },
        ]
      : daily.passages
  }, [
    dateKey,
    readingSettings.showOt,
    readingSettings.showWisdom,
    readingSettings.showNt,
    readingSettings.customReadingPlan,
    readingSettings.showSpurgeonDevotional,
  ])

  if (passages.length === 0) return null

  return (
    <CommandSubGroup nested={nested}>
      {passages.map((passage) => {
        const isDone = completedIds.includes(passage.id)
        return (
          <CommandItem
            key={passage.id}
            value={`today reading ${passage.reference} ${passage.label}`}
            className={itemClassName}
            onSelect={() => onSelectPassage(passage.id)}
          >
            {isDone ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
            ) : (
              <Circle
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60"
                aria-hidden="true"
              />
            )}
            <span className="truncate">{passage.reference}</span>
          </CommandItem>
        )
      })}
    </CommandSubGroup>
  )
}

type PaletteMode = 'commands' | 'search'

const TIER_DIRECT_JUMP = '__tier_jump'
const TIER_GRAPH_MATCH = '__tier_graph'
const TIER_FALLBACK_SEARCH = '__tier_search'

/**
 * Tiered cmdk filter for Command Mode so matching palette commands and links always
 * outrank secondary Bible Graph matches and fallback search shortcuts when typing.
 */
function paletteCommandFilter(value: string, search: string, keywords?: string[]): number {
  const normalizedSearch = search.trim().replace(/\s+/g, ' ')
  if (!normalizedSearch) return 1

  if (keywords?.includes(TIER_FALLBACK_SEARCH)) {
    return value.includes('meaning') ? 0.15 : 0.1
  }
  if (keywords?.includes(TIER_DIRECT_JUMP)) {
    return 0.42
  }
  if (keywords?.includes(TIER_GRAPH_MATCH)) {
    const cleanKeywords = keywords.filter((k) => k !== TIER_GRAPH_MATCH)
    const base = defaultFilter(value, normalizedSearch, cleanKeywords)
    return 0.3 + base * 0.1
  }

  const base = defaultFilter(value, normalizedSearch, keywords)
  return base > 0 ? 0.5 + base * 0.5 : 0
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenVerseOfTheDay?: () => void
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenVerseOfTheDay,
}: CommandPaletteProps) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { isPublicMode } = useAuth()
  const { activeDateKey, setActiveDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()
  const audio = usePassageAudio()
  const bibleGraph = useBibleGraph()
  const semantic = useSemanticBible()
  const updateStatus = useAppUpdateStatus()
  const isCheckingUpdate = updateStatus === 'checking' || updateStatus === 'update-ready'
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive
  const isMobile = useIsMobile()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<PaletteMode>('commands')
  const isSearchMode = mode === 'search'

  const dateSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const normalizedQuery = query.trim().replace(/\s+/g, ' ')
  const isSearching = normalizedQuery.length > 0
  const isBibleMode = pathname === '/bible' || pathname.startsWith('/bible/')

  // Warm the ONNX embedding worker only when the user explicitly enters Search Mode
  useEffect(() => {
    if (open && isSearchMode && semantic.isDownloaded && !semantic.engineReady && !semantic.isBusy) {
      semantic.warmEngine()
    }
  }, [open, isSearchMode, semantic])

  const graphMatches = useMemo(() => {
    if (!bibleGraphActive || normalizedQuery.length < 2) return []
    return searchBibleGraphDirectory(bibleGraph.directory, normalizedQuery, isSearchMode ? 6 : 5)
  }, [bibleGraphActive, bibleGraph.directory, normalizedQuery, isSearchMode])

  const eventById = useMemo(() => {
    const map = new Map<string, { name: string; dateLabel: string | null }>()
    for (const ev of bibleGraph.directory?.events ?? []) {
      map.set(ev.id, { name: ev.name, dateLabel: formatEventStartDate(ev.startDate) })
    }
    return map
  }, [bibleGraph.directory?.events])

  const parsedRef = useMemo(
    () => parseBibleReferenceQuery(normalizedQuery, { allowBookOnly: true }),
    [normalizedQuery],
  )
  const isExplicitChapterRef = Boolean(parsedRef && /\d/.test(normalizedQuery))

  // Semantic search only runs inside dedicated Search Mode — zero ONNX/WASM cost in Command Mode
  const paletteSemantic = useSemanticPaletteSearchQuery(normalizedQuery, {
    enabled: open && isSearchMode && semantic.isDownloaded && !isExplicitChapterRef,
    includeTimeline: bibleGraphActive,
    bibleLimit: 4,
    timelineLimit: 4,
  })

  const semanticBibleResults =
    isSearchMode && paletteSemantic.isActive && !paletteSemantic.isPendingSearch
      ? (paletteSemantic.data?.bibleResults ?? [])
      : []

  const semanticTimelineResults = useMemo(() => {
    if (
      !isSearchMode ||
      !paletteSemantic.isActive ||
      paletteSemantic.isPendingSearch ||
      !paletteSemantic.data
    ) {
      return []
    }
    const existingEventIds = new Set(
      graphMatches.filter((m) => m.type === 'events').map((m) => m.id),
    )
    const out: Array<{ id: string; name: string; dateLabel: string | null; score: number }> = []
    for (const hit of paletteSemantic.data.timelineHits) {
      if (existingEventIds.has(hit.eventId)) continue
      const meta = eventById.get(hit.eventId)
      if (!meta) continue
      out.push({
        id: hit.eventId,
        name: meta.name,
        dateLabel: meta.dateLabel,
        score: hit.score,
      })
    }
    return out
  }, [
    isSearchMode,
    paletteSemantic.isActive,
    paletteSemantic.isPendingSearch,
    paletteSemantic.data,
    graphMatches,
    eventById,
  ])
  const parsedRefLabel = parsedRef
    ? `${parsedRef.book.name} ${parsedRef.chapter}${
        parsedRef.verse !== undefined
          ? `:${parsedRef.verse}${
              parsedRef.endVerse !== undefined ? `–${parsedRef.endVerse}` : ''
            }`
          : ''
      }`
    : null

  useDisableMobileBackNav(open && isMobile)

  const closePalette = () => {
    setQuery('')
    setMode('commands')
    onOpenChange(false)
  }

  const switchMode = (nextMode: PaletteMode, focusInput = false) => {
    hapticTap()
    setMode(nextMode)
    if (focusInput) {
      window.requestAnimationFrame(() => {
        inputRef.current?.focus()
      })
    }
  }

  const runAction = (action: () => void) => {
    hapticTap()
    closePalette()
    action()
  }

  const runToggle = (action: () => void) => {
    hapticTap()
    action()
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery('')
      setMode('commands')
    }
    onOpenChange(nextOpen)
  }

  const nextThemeLabel =
    theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'

  const showAudioWidget = !isSearchMode && audio.isOpen && Boolean(audio.activeTrack) && !isSearching
  const childItemClassName = !isSearching
    ? 'min-h-[38px] py-2 text-foreground/90 sm:min-h-0 sm:py-1.5'
    : undefined

  const dailyPracticeGroup = !isPublicMode && (
    <CommandGroup heading="Daily Practice">
      {onOpenVerseOfTheDay && (
        <CommandItem
          value="Verse of the Day daily verse votd scripture"
          onSelect={() => runAction(onOpenVerseOfTheDay)}
        >
          <Sunrise className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="font-medium">Verse of the Day</span>
        </CommandItem>
      )}
      <CommandItem
        value="Today's Reading daily devo read plan"
        onSelect={() =>
          runAction(() => {
            setActiveDateKey(todayKey)
            void navigate({ to: '/read' })
            window.scrollTo({ top: 0 })
          })
        }
      >
        <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Today’s Reading</span>
      </CommandItem>
      <TodayReadingSubItems
        dateKey={todayKey}
        nested={!isSearching}
        itemClassName={childItemClassName}
        onSelectPassage={(passageId) =>
          runAction(() => {
            setActiveDateKey(todayKey)
            void navigate({
              to: '/read',
              search: { passage: passageId },
            })
            window.scrollTo({ top: 0 })
          })
        }
      />

      <CommandItem
        value="Reflect journal daily reflection"
        onSelect={() => runAction(() => void navigate({ to: '/reflect', search: dateSearch }))}
      >
        <NotebookPen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Reflect</span>
      </CommandItem>
      <CommandSubGroup nested={!isSearching}>
        <CommandItem
          value="Write Edit Today's Reflection journal entry"
          className={childItemClassName}
          onSelect={() =>
            runAction(() => void navigate({ to: '/reflect/edit', search: dateSearch }))
          }
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Write Today’s Reflection</span>
        </CommandItem>
        <CommandItem
          value="Reflection Archive past reflections history"
          className={childItemClassName}
          onSelect={() => runAction(() => void navigate({ to: '/reflect/archive' }))}
        >
          <Archive className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Reflection Archive</span>
        </CommandItem>
      </CommandSubGroup>

      <CommandItem
        value="Pray prayer list"
        onSelect={() => runAction(() => void navigate({ to: '/pray' }))}
      >
        <HeartHandshake className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Pray</span>
      </CommandItem>
      <CommandSubGroup nested={!isSearching}>
        <CommandItem
          value="New Prayer create add prayer request"
          className={childItemClassName}
          onSelect={() => runAction(() => void navigate({ to: '/pray/new' }))}
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>New Prayer</span>
        </CommandItem>
        <CommandItem
          value="The Lord's Prayer guided prayer"
          className={childItemClassName}
          onSelect={() => runAction(() => void navigate({ to: '/pray/lords-prayer' }))}
        >
          <ScrollText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>The Lord’s Prayer</span>
        </CommandItem>
      </CommandSubGroup>
    </CommandGroup>
  )

  const bibleGroup = (
    <CommandGroup heading="Bible">
      <CommandItem
        value="Bible Reader scripture open read"
        onSelect={() => runAction(() => void navigate({ to: '/bible' }))}
      >
        <BookMarked className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Bible Reader</span>
      </CommandItem>
      <CommandSubGroup nested={!isSearching}>
        <CommandItem
          value="Bible Books browse chapters testament"
          className={childItemClassName}
          onSelect={() => runAction(() => void navigate({ to: '/bible/browse' }))}
        >
          <Library className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Browse Books</span>
        </CommandItem>
        <CommandItem
          value="Bible Search keyword semantic meaning"
          className={childItemClassName}
          onSelect={() => runAction(() => void navigate({ to: '/bible/search' }))}
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Search Bible</span>
        </CommandItem>
        {!isPublicMode && (
          <>
            <CommandItem
              value="Bookmarks saved chapters verses"
              className={childItemClassName}
              onSelect={() => runAction(() => void navigate({ to: '/bible/bookmarks' }))}
            >
              <Bookmark className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Bookmarks</span>
            </CommandItem>
            <CommandItem
              value="Highlights tagged verses categories"
              className={childItemClassName}
              onSelect={() => runAction(() => void navigate({ to: '/bible/highlights' }))}
            >
              <Highlighter
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Highlights</span>
            </CommandItem>
            <CommandItem
              value="Margin Notes study notes journal"
              className={childItemClassName}
              onSelect={() => runAction(() => void navigate({ to: '/bible/notes' }))}
            >
              <Feather className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Margin Notes</span>
            </CommandItem>
            <CommandItem
              value="Reading History recent chapters"
              className={childItemClassName}
              onSelect={() => runAction(() => void navigate({ to: '/bible/history' }))}
            >
              <History className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Reading History</span>
            </CommandItem>
          </>
        )}
      </CommandSubGroup>
    </CommandGroup>
  )

  const studyResourcesGroup = bibleGraphActive ? (
    <CommandGroup heading="Study Resources">
      <CommandItem
        value="Bible Timeline chronology events graph history study resources"
        onSelect={() => runAction(() => void navigate({ to: '/bible/timeline' }))}
      >
        <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Timeline</span>
      </CommandItem>
      <CommandItem
        value="Bible Graph network connections nodes people places events study resources"
        onSelect={() => runAction(() => void navigate({ to: '/bible/graph' }))}
      >
        <GitBranch className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Bible Graph</span>
      </CommandItem>
      <CommandItem
        value="Bible Map atlas geography places terrain study resources"
        onSelect={() => runAction(() => void navigate({ to: '/bible/map' }))}
      >
        <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">Bible Map</span>
      </CommandItem>
    </CommandGroup>
  ) : null

  const preferencesGroup = (
    <CommandGroup heading="Preferences">
      {audio.isOpen && isSearching && (
        <>
          <CommandItem
            value="Audio play pause resume listen"
            onSelect={() => runAction(() => audio.togglePlayPause())}
          >
            {audio.isPlaying ? (
              <Pause className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span className="truncate">
              {audio.isPlaying ? 'Pause Audio' : 'Resume Audio'}
              {audio.activeTrack ? ` (${audio.activeTrack.label})` : ''}
            </span>
          </CommandItem>
          <CommandItem
            value="Ambient Listening Mode audio overlay"
            onSelect={() => runAction(() => audio.enterAmbient())}
          >
            <AudioWaveform className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Ambient Listening Mode</span>
          </CommandItem>
          <CommandItem
            value="Stop Close Audio playback"
            onSelect={() => runAction(() => audio.close())}
          >
            <Square className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Stop Audio</span>
          </CommandItem>
        </>
      )}
      {!isPublicMode && (
        <>
          <CommandItem
            value="Settings preferences appearance audio addons offline meaning search"
            onSelect={() => runAction(() => void navigate({ to: '/settings' }))}
          >
            <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium">Settings</span>
          </CommandItem>
          <CommandSubGroup nested={!isSearching}>
            <CommandItem
              value="Toggle Red Letters words of Christ Jesus"
              className={childItemClassName}
              onSelect={() =>
                runToggle(
                  () => void updateReadingSettings({ redLetters: !readingSettings.redLetters }),
                )
              }
            >
              <Type className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{readingSettings.redLetters ? 'Hide Red Letters' : 'Show Red Letters'}</span>
              <CommandShortcut>{readingSettings.redLetters ? 'On' : 'Off'}</CommandShortcut>
            </CommandItem>
            <CommandItem
              value="Toggle Verse Numbers chapter numbers"
              className={childItemClassName}
              onSelect={() =>
                runToggle(
                  () =>
                    void updateReadingSettings({
                      showVerseNumbers: !readingSettings.showVerseNumbers,
                    }),
                )
              }
            >
              <Hash className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                {readingSettings.showVerseNumbers ? 'Hide Verse Numbers' : 'Show Verse Numbers'}
              </span>
              <CommandShortcut>{readingSettings.showVerseNumbers ? 'On' : 'Off'}</CommandShortcut>
            </CommandItem>
            <CommandItem
              value="Toggle Footnotes markers cross references study notes"
              className={childItemClassName}
              onSelect={() =>
                runToggle(
                  () =>
                    void updateReadingSettings({
                      showFootnotes: !readingSettings.showFootnotes,
                    }),
                )
              }
            >
              <Asterisk className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{readingSettings.showFootnotes ? 'Hide Footnotes' : 'Show Footnotes'}</span>
              <CommandShortcut>{readingSettings.showFootnotes ? 'On' : 'Off'}</CommandShortcut>
            </CommandItem>
            <CommandItem
              value="Switch Theme appearance dark light mode"
              className={childItemClassName}
              onSelect={() => runToggle(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span>{nextThemeLabel}</span>
            </CommandItem>
            {theme !== 'system' && (
              <CommandItem
                value="Use System Theme auto appearance"
                className={childItemClassName}
                onSelect={() => runToggle(() => setTheme('system'))}
              >
                <Monitor
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Use System Theme</span>
              </CommandItem>
            )}
            {!isSearching ? (
              <CommandItem
                value="Color Palette Theme Switcher parchment sepia sage slate midnight random"
                className={childItemClassName}
                onSelect={() => {
                  const idx = QUICK_COLOR_THEMES.indexOf(readingSettings.colorTheme)
                  const next = QUICK_COLOR_THEMES[(idx + 1) % QUICK_COLOR_THEMES.length]!
                  runToggle(() => void updateReadingSettings({ colorTheme: next }))
                }}
              >
                <Palette
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">
                  Color ·{' '}
                  <span className="text-muted-foreground">
                    {COLOR_PALETTE_LABELS[readingSettings.colorTheme]}
                  </span>
                </span>
                <span
                  role="group"
                  aria-label="Quick color palette switcher"
                  className="ml-auto flex shrink-0 items-center gap-1.5"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {QUICK_COLOR_THEMES.map((id) => {
                    const active = readingSettings.colorTheme === id
                    const label = COLOR_PALETTE_LABELS[id]
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-label={`Switch color palette to ${label}`}
                        aria-pressed={active}
                        title={label}
                        onClick={(e) => {
                          e.stopPropagation()
                          runToggle(() => void updateReadingSettings({ colorTheme: id }))
                        }}
                        className={cn(
                          'inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active && 'ring-2 ring-primary ring-offset-1 ring-offset-popover',
                        )}
                      >
                        <ColorPaletteSwatch themeId={id} className="h-4 w-4" />
                      </button>
                    )
                  })}
                </span>
              </CommandItem>
            ) : (
              QUICK_COLOR_THEMES.map((id) => {
                const label = COLOR_PALETTE_LABELS[id]
                const active = readingSettings.colorTheme === id
                return (
                  <CommandItem
                    key={`color-theme:${id}`}
                    value={`Color Palette Theme ${label} appearance`}
                    onSelect={() =>
                      runToggle(() => void updateReadingSettings({ colorTheme: id }))
                    }
                  >
                    <ColorPaletteSwatch themeId={id} className="h-4 w-4" />
                    <span>Color: {label}</span>
                    {active && <CommandShortcut>Active</CommandShortcut>}
                  </CommandItem>
                )
              })
            )}
            <CommandItem
              value="Check for Updates refresh app version reload pwa"
              className={childItemClassName}
              onSelect={() =>
                runAction(() => {
                  if (!isCheckingUpdate) {
                    void checkForAppUpdate()
                  }
                })
              }
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5 shrink-0 text-muted-foreground',
                  isCheckingUpdate && 'animate-spin text-primary',
                )}
                aria-hidden="true"
              />
              <span>Check for Updates</span>
              {isCheckingUpdate && (
                <CommandShortcut>
                  {updateStatus === 'update-ready' ? 'Updating…' : 'Checking…'}
                </CommandShortcut>
              )}
            </CommandItem>
          </CommandSubGroup>
        </>
      )}
    </CommandGroup>
  )

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      commandProps={{
        loop: true,
        shouldFilter: !isSearchMode,
        filter: paletteCommandFilter,
      }}
      mobileFooterAction={
        <button
          type="button"
          aria-pressed={isSearchMode}
          aria-label={isSearchMode ? 'Switch back to commands' : 'Switch to search mode'}
          onClick={() => switchMode(isSearchMode ? 'commands' : 'search', !isSearchMode)}
          className={cn(
            'flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isSearchMode
              ? 'border-primary/50 bg-primary text-primary-foreground hover:bg-primary/90'
              : 'border-border/80 bg-popover/95 text-primary hover:bg-accent dark:border-foreground/15',
          )}
        >
          {isSearchMode ? (
            <CommandIcon className="h-5 w-5" aria-hidden="true" />
          ) : (
            <SearchSparkles className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      }
    >
      <CommandInput
        ref={inputRef}
        value={query}
        onValueChange={setQuery}
        onClear={() => setQuery('')}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault()
            switchMode(isSearchMode ? 'commands' : 'search')
          } else if (e.key === 'Backspace' && isSearchMode && query.length === 0) {
            e.preventDefault()
            switchMode('commands')
          }
        }}
        leading={
          isSearchMode ? (
            <SearchSparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          ) : undefined
        }
        trailing={
          isSearchMode ? (
            <button
              type="button"
              onClick={() => switchMode('commands')}
              aria-label="Back to commands"
              className="hidden h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-primary/35 bg-primary/10 px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <CommandIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Commands</span>
              <kbd className="rounded border border-primary/25 bg-background/70 px-1 py-px font-sans text-[10px] font-medium text-primary/80">
                Tab
              </kbd>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('search', true)}
              aria-label="Switch to semantic search mode"
              className="hidden h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-muted/55 px-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <SearchSparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Search</span>
              <kbd className="rounded border border-border/70 bg-background/75 px-1 py-px font-sans text-[10px] font-medium text-muted-foreground">
                Tab
              </kbd>
            </button>
          )
        }
        placeholder={
          isSearchMode
            ? bibleGraphActive
              ? 'Search Scripture, timeline & people…'
              : 'Search Scripture by meaning or reference…'
            : 'Jump to a verse, page, or action…'
        }
        aria-label={isSearchMode ? 'Semantic Scripture and timeline search' : 'Command palette search'}
      />
      <CommandList>
        {isSearchMode ? (
          <>
            {/* Dedicated Search Mode: clean empty state & quick links */}
            {!isSearching ? (
              <>
                {!semantic.isDownloaded && (
                  <>
                    <CommandGroup heading="Meaning Search">
                      <CommandItem
                        value="enable meaning search settings"
                        onSelect={() => runAction(() => void navigate({ to: '/settings' }))}
                      >
                        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground">Enable Meaning Search</p>
                          <p className="truncate text-xs text-muted-foreground">
                            Download the offline model in Settings for instant thematic results
                          </p>
                        </div>
                        <CommandShortcut>Settings</CommandShortcut>
                      </CommandItem>
                    </CommandGroup>
                    <CommandSeparator />
                  </>
                )}

                <CommandGroup heading="Open Full Search">
                  <CommandItem
                    value="open full bible search"
                    onSelect={() => runAction(() => void navigate({ to: '/bible/search' }))}
                  >
                    <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>Bible Search</span>
                  </CommandItem>
                  {bibleGraphActive && (
                    <CommandItem
                      value="open bible timeline"
                      onSelect={() => runAction(() => void navigate({ to: '/bible/timeline' }))}
                    >
                      <Clock
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>Timeline</span>
                    </CommandItem>
                  )}
                </CommandGroup>
              </>
            ) : (
              <>
                {parsedRef && parsedRefLabel && (
                  <>
                    <CommandGroup heading="Direct Jump">
                      <CommandItem
                        value={`jump ${parsedRefLabel}`}
                        onSelect={() =>
                          runAction(() => {
                            void navigate({
                              to: '/bible',
                              search: {
                                book: parsedRef.book.bookId,
                                chapter: parsedRef.chapter,
                                verse: parsedRef.verse,
                                endVerse: parsedRef.endVerse,
                              },
                            })
                            window.scrollTo({ top: 0 })
                          })
                        }
                      >
                        <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate font-medium">Jump to {parsedRefLabel}</span>
                        <CommandShortcut>Bible</CommandShortcut>
                      </CommandItem>
                    </CommandGroup>
                    <CommandSeparator />
                  </>
                )}

                {paletteSemantic.isPendingSearch && (
                  <>
                    <div
                      role="status"
                      aria-label="Searching Scripture by meaning"
                      className="space-y-2 px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin text-primary"
                          aria-hidden="true"
                        />
                        <span>
                          {bibleGraphActive
                            ? 'Searching Scripture & timeline by meaning…'
                            : 'Searching Scripture by meaning…'}
                        </span>
                      </div>
                      <div aria-hidden="true" className="space-y-1.5">
                        <div className="animate-pulse space-y-1 rounded-lg bg-muted/40 px-2.5 py-2">
                          <div className="h-3.5 w-28 rounded bg-muted" />
                          <div className="h-3 w-5/6 rounded bg-muted/75" />
                        </div>
                        <div className="animate-pulse space-y-1 rounded-lg bg-muted/40 px-2.5 py-2">
                          <div className="h-3.5 w-24 rounded bg-muted" />
                          <div className="h-3 w-3/4 rounded bg-muted/75" />
                        </div>
                      </div>
                    </div>
                    <CommandSeparator />
                  </>
                )}

                {semanticBibleResults.length > 0 && (
                  <>
                    <CommandGroup heading="Scripture · Meaning">
                      {semanticBibleResults.map((match) => (
                        <CommandItem
                          key={`semantic-bible:${match.id}`}
                          value={`semantic-bible:${match.id}`}
                          className="items-start py-2"
                          onSelect={() =>
                            runAction(() => {
                              void navigate({
                                to: '/bible',
                                search: {
                                  book: match.bookId,
                                  chapter: match.chapter,
                                  verse: match.startVerse,
                                  ...(match.endVerse > match.startVerse
                                    ? { endVerse: match.endVerse }
                                    : {}),
                                },
                              })
                              window.scrollTo({ top: 0 })
                            })
                          }
                        >
                          <BookOpen
                            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-foreground">
                                {match.ref}
                              </span>
                              <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                                {Math.round(match.score * 100)}%
                              </span>
                            </div>
                            <p className="line-clamp-1 text-xs text-muted-foreground">
                              {match.text}
                            </p>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                    <CommandSeparator />
                  </>
                )}

                {semanticTimelineResults.length > 0 && (
                  <>
                    <CommandGroup heading="Events · Meaning">
                      {semanticTimelineResults.map((ev) => (
                        <CommandItem
                          key={`semantic-timeline:${ev.id}`}
                          value={`semantic-timeline:${ev.id}`}
                          onSelect={() =>
                            runAction(() => {
                              void navigate({
                                to: '/bible/graph/$type/$id',
                                params: { type: 'events', id: ev.id },
                              })
                              window.scrollTo({ top: 0 })
                            })
                          }
                        >
                          <BibleEntityIcon type="events" className="h-4 w-4" />
                          <span className="truncate font-medium">{ev.name}</span>
                          {ev.dateLabel && <CommandShortcut>{ev.dateLabel}</CommandShortcut>}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                    <CommandSeparator />
                  </>
                )}

                {graphMatches.length > 0 && (
                  <>
                    <CommandGroup heading="Bible Graph">
                      {graphMatches.map((match) => (
                        <CommandItem
                          key={`${match.type}:${match.id}`}
                          value={`graph:${match.type}:${match.id}`}
                          onSelect={() =>
                            runAction(() => {
                              void navigate({
                                to: '/bible/graph/$type/$id',
                                params: { type: match.type, id: match.id },
                              })
                              window.scrollTo({ top: 0 })
                            })
                          }
                        >
                          <BibleEntityIcon type={match.type} className="h-4 w-4" />
                          <span className="truncate font-medium">{match.name}</span>
                          {match.subtitle && <CommandShortcut>{match.subtitle}</CommandShortcut>}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                    <CommandSeparator />
                  </>
                )}

                {normalizedQuery.length >= 2 && (
                  <CommandGroup heading="Full Search">
                    <CommandItem
                      value="full-meaning-search"
                      onSelect={() =>
                        runAction(() => {
                          void navigate({
                            to: '/bible/search',
                            search: { q: normalizedQuery, mode: 'semantic' },
                          })
                        })
                      }
                    >
                      <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate">Search Bible for “{normalizedQuery}”</span>
                      <CommandShortcut>Meaning</CommandShortcut>
                    </CommandItem>
                    <CommandItem
                      value="full-keyword-search"
                      onSelect={() =>
                        runAction(() => {
                          void navigate({
                            to: '/bible/search',
                            search: { q: normalizedQuery, mode: 'keyword' },
                          })
                        })
                      }
                    >
                      <Search
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="truncate">Search Bible for “{normalizedQuery}”</span>
                      <CommandShortcut>Keyword</CommandShortcut>
                    </CommandItem>
                    {bibleGraphActive && (
                      <CommandItem
                        value="full-timeline-search"
                        onSelect={() =>
                          runAction(() => {
                            void navigate({
                              to: '/bible/timeline',
                              search: {
                                q: normalizedQuery,
                                mode: semantic.isDownloaded ? 'semantic' : 'keyword',
                              },
                            })
                            window.scrollTo({ top: 0 })
                          })
                        }
                      >
                        <Clock
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="truncate">Explore “{normalizedQuery}” on Timeline</span>
                        <CommandShortcut>Timeline</CommandShortcut>
                      </CommandItem>
                    )}
                  </CommandGroup>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {showAudioWidget && (
              <CommandPaletteAudioWidget
                onEnterAmbient={() => runAction(() => audio.enterAmbient())}
              />
            )}

            <CommandEmpty>No matching commands found.</CommandEmpty>

            {isBibleMode ? (
              <>
                {bibleGroup}
                {dailyPracticeGroup && (
                  <>
                    <CommandSeparator />
                    {dailyPracticeGroup}
                  </>
                )}
                {studyResourcesGroup && (
                  <>
                    <CommandSeparator />
                    {studyResourcesGroup}
                  </>
                )}
                <CommandSeparator />
                {preferencesGroup}
              </>
            ) : (
              <>
                {dailyPracticeGroup}
                {dailyPracticeGroup && <CommandSeparator />}
                {bibleGroup}
                {studyResourcesGroup && (
                  <>
                    <CommandSeparator />
                    {studyResourcesGroup}
                  </>
                )}
                <CommandSeparator />
                {preferencesGroup}
              </>
            )}

            {graphMatches.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Bible Graph">
                  {graphMatches.map((match) => (
                    <CommandItem
                      key={`${match.type}:${match.id}`}
                      value={`${normalizedQuery} ${match.name} ${match.subtitle ?? ''}`}
                      keywords={[TIER_GRAPH_MATCH, match.name]}
                      onSelect={() =>
                        runAction(() => {
                          void navigate({
                            to: '/bible/graph/$type/$id',
                            params: { type: match.type, id: match.id },
                          })
                          window.scrollTo({ top: 0 })
                        })
                      }
                    >
                      <BibleEntityIcon type={match.type} className="h-4 w-4" />
                      <span className="truncate font-medium">{match.name}</span>
                      {match.subtitle && <CommandShortcut>{match.subtitle}</CommandShortcut>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {(parsedRef || normalizedQuery.length >= 2) && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Scripture">
                  {parsedRef && parsedRefLabel && (
                    <CommandItem
                      value={normalizedQuery}
                      keywords={[TIER_DIRECT_JUMP, 'jump', parsedRefLabel, 'bible']}
                      onSelect={() =>
                        runAction(() => {
                          void navigate({
                            to: '/bible',
                            search: {
                              book: parsedRef.book.bookId,
                              chapter: parsedRef.chapter,
                              verse: parsedRef.verse,
                              endVerse: parsedRef.endVerse,
                            },
                          })
                          window.scrollTo({ top: 0 })
                        })
                      }
                    >
                      <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate font-medium">Jump to {parsedRefLabel}</span>
                      <CommandShortcut>Bible</CommandShortcut>
                    </CommandItem>
                  )}

                  {normalizedQuery.length >= 2 && (
                    <>
                      <CommandItem
                        value={`${normalizedQuery} search mode meaning`}
                        keywords={[TIER_FALLBACK_SEARCH, 'search', 'bible', 'semantic', 'timeline']}
                        onSelect={() => switchMode('search', true)}
                      >
                        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">Search “{normalizedQuery}” in Search Mode</span>
                        <CommandShortcut>Tab</CommandShortcut>
                      </CommandItem>
                      <CommandItem
                        value={`${normalizedQuery} keyword`}
                        keywords={[TIER_FALLBACK_SEARCH, 'search', 'bible']}
                        onSelect={() =>
                          runAction(() => {
                            void navigate({
                              to: '/bible/search',
                              search: { q: normalizedQuery, mode: 'keyword' },
                            })
                          })
                        }
                      >
                        <Search
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="truncate">Search “{normalizedQuery}”</span>
                        <CommandShortcut>Keyword</CommandShortcut>
                      </CommandItem>
                    </>
                  )}
                </CommandGroup>
              </>
            )}
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
