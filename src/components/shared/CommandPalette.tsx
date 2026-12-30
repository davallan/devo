import { useMemo, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Archive,
  ArrowRight,
  Asterisk,
  AudioWaveform,
  Bookmark,
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Feather,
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
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Square,
  Sun,
  Sunrise,
  Type,
  User,
  Users,
  X,
} from 'lucide-react'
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
import { usePreferences } from '@/contexts/preferences-context'
import { AudioScrubberBar } from '@/features/bible/components/AudioScrubberBar'
import { parseBibleReferenceQuery } from '@/features/bible/data/bibleBooks'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { useReadingProgress } from '@/features/bible/hooks/useReadingProgress'
import { searchBibleGraphDirectory } from '@/features/bible/lib/theographicApi'
import { useDisableMobileBackNav } from '@/hooks/useDisableMobileBackNav'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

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
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive
  const isMobile = useIsMobile()
  const [query, setQuery] = useState('')

  const dateSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const normalizedQuery = query.trim().replace(/\s+/g, ' ')
  const isSearching = normalizedQuery.length > 0
  const isBibleMode = pathname === '/bible' || pathname.startsWith('/bible/')

  const graphMatches = useMemo(() => {
    if (!bibleGraphActive || normalizedQuery.length < 2) return []
    return searchBibleGraphDirectory(bibleGraph.directory, normalizedQuery, 5)
  }, [bibleGraphActive, bibleGraph.directory, normalizedQuery])

  const parsedRef = useMemo(
    () => parseBibleReferenceQuery(normalizedQuery, { allowBookOnly: true }),
    [normalizedQuery],
  )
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
    onOpenChange(false)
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
    }
    onOpenChange(nextOpen)
  }

  const nextThemeLabel =
    theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'

  const showAudioWidget = audio.isOpen && Boolean(audio.activeTrack) && !isSearching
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

  const bibleAndStudyGroup = (
    <CommandGroup heading="Bible & Study">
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
            {bibleGraphActive && (
              <CommandItem
                value="Bible Timeline chronology events graph history"
                className={childItemClassName}
                onSelect={() => runAction(() => void navigate({ to: '/bible/timeline' }))}
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Bible Timeline</span>
              </CommandItem>
            )}
          </>
        )}
      </CommandSubGroup>
    </CommandGroup>
  )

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
          </CommandSubGroup>
        </>
      )}
    </CommandGroup>
  )

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      commandProps={{ loop: true }}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        onClear={() => setQuery('')}
        placeholder="Jump to a verse, page, or action…"
        aria-label="Command palette search"
      />
      <CommandList>
        {showAudioWidget && (
          <CommandPaletteAudioWidget
            onEnterAmbient={() => runAction(() => audio.enterAmbient())}
          />
        )}

        <CommandEmpty>No matching commands found.</CommandEmpty>

        {(parsedRef || normalizedQuery.length >= 2) && (
          <>
            <CommandGroup heading="Scripture">
              {parsedRef && parsedRefLabel && (
                <CommandItem
                  value={normalizedQuery}
                  keywords={['jump', parsedRefLabel, 'bible']}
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
                    value={`${normalizedQuery} meaning`}
                    keywords={['search', 'bible', 'semantic']}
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
                    <span className="truncate">Search “{normalizedQuery}”</span>
                    <CommandShortcut>Meaning</CommandShortcut>
                  </CommandItem>
                  <CommandItem
                    value={`${normalizedQuery} keyword`}
                    keywords={['search', 'bible']}
                    onSelect={() =>
                      runAction(() => {
                        void navigate({
                          to: '/bible/search',
                          search: { q: normalizedQuery, mode: 'keyword' },
                        })
                      })
                    }
                  >
                    <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">Search “{normalizedQuery}”</span>
                    <CommandShortcut>Keyword</CommandShortcut>
                  </CommandItem>
                </>
              )}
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
                  value={`${normalizedQuery} ${match.name} ${match.subtitle ?? ''}`}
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
                  {match.type === 'people' ? (
                    <User className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : match.type === 'places' ? (
                    <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : match.type === 'events' ? (
                    <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                  <span className="truncate font-medium">{match.name}</span>
                  {match.subtitle && <CommandShortcut>{match.subtitle}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        {isBibleMode ? (
          <>
            {bibleAndStudyGroup}
            {dailyPracticeGroup && (
              <>
                <CommandSeparator />
                {dailyPracticeGroup}
              </>
            )}
            <CommandSeparator />
            {preferencesGroup}
          </>
        ) : (
          <>
            {dailyPracticeGroup}
            {dailyPracticeGroup && <CommandSeparator />}
            {bibleAndStudyGroup}
            <CommandSeparator />
            {preferencesGroup}
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
