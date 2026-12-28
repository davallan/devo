import { useMemo, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Archive,
  ArrowRight,
  AudioWaveform,
  Bookmark,
  BookMarked,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Feather,
  Hash,
  HeartHandshake,
  Highlighter,
  History,
  Library,
  Loader2,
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
  Square,
  Sun,
  Type,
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
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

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
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const trackKey = activeTrack ? `${activeTrack.bookId}:${activeTrack.chapterNumber}` : ''
  const [prevTrackKey, setPrevTrackKey] = useState(trackKey)
  if (prevTrackKey !== trackKey) {
    setPrevTrackKey(trackKey)
    setScrubTime(null)
  }

  if (!isOpen || !activeTrack) return null

  const hasMultipleTracks = tracks.length > 1
  const canPrev = activeTrackIndex > 0
  const canNext = activeTrackIndex < tracks.length - 1
  const displayTime = scrubTime !== null ? scrubTime : currentTime

  return (
    <div
      role="region"
      aria-label="Audio playback"
      className="mb-2 rounded-xl border border-border/80 bg-muted/45 p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              isPlaying ? 'animate-pulse bg-primary' : 'bg-muted-foreground/45',
            )}
          />
          <div className="min-w-0">
            <p className="truncate font-serif text-sm font-semibold leading-tight text-foreground">
              {activeTrack.label}
            </p>
            {(activeReaderLabel || hasMultipleTracks) && (
              <p className="truncate text-[11px] text-muted-foreground">
                {activeReaderLabel}
                {activeReaderLabel && hasMultipleTracks ? ' · ' : ''}
                {hasMultipleTracks ? `${activeTrackIndex + 1} of ${tracks.length}` : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {hasMultipleTracks && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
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
                className="h-7 w-7 text-muted-foreground"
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
            className="h-7 w-7 text-muted-foreground"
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
            className="h-7 w-7 text-muted-foreground"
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

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="default"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full"
          onClick={() => {
            hapticTap()
            togglePlayPause()
          }}
          aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause audio' : 'Play audio'}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px]" />
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          onClick={() => {
            hapticTap()
            skipBy(-15)
          }}
          aria-label="Rewind 15 seconds"
          title="Rewind 15s"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>

        <div className="flex min-w-0 flex-1 flex-col">
          <AudioScrubberBar
            trackKey={trackKey}
            currentTime={currentTime}
            duration={duration}
            isPlaying={isPlaying}
            ariaLabel="Seek audio"
            onSeek={seek}
            onScrubTimeChange={setScrubTime}
          />
          <div className="-mt-1 flex items-center justify-between text-[10px] tabular-nums text-muted-foreground">
            <span>{formatTime(displayTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-2 flex items-center justify-between gap-2 rounded-md bg-destructive/10 px-2.5 py-1 text-xs text-destructive"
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

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { isPublicMode } = useAuth()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()
  const audio = usePassageAudio()
  const [query, setQuery] = useState('')

  const dateSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const trimmedQuery = query.trim()
  const isSearching = trimmedQuery.length > 0

  const isBibleMode = pathname === '/bible' || pathname.startsWith('/bible/')
  const isBibleReaderRoute = pathname === '/bible' || pathname === '/bible/'
  const isReadRoute = pathname === '/read' || pathname === '/read/'
  const isReflectRoute = pathname === '/reflect' || pathname === '/reflect/'
  const isReflectEditRoute = pathname === '/reflect/edit'
  const isReflectArchiveRoute = pathname === '/reflect/archive'
  const isPrayRoute = pathname === '/pray' || pathname === '/pray/'
  const isPrayNewRoute = pathname === '/pray/new'
  const isLordsPrayerRoute = pathname === '/pray/lords-prayer'
  const isSettingsRoute = pathname === '/settings' || pathname.startsWith('/settings/')

  const parsedRef = useMemo(() => parseBibleReferenceQuery(trimmedQuery), [trimmedQuery])
  const parsedRefLabel = parsedRef
    ? `${parsedRef.book.name} ${parsedRef.chapter}${
        parsedRef.verse !== undefined
          ? `:${parsedRef.verse}${
              parsedRef.endVerse !== undefined ? `–${parsedRef.endVerse}` : ''
            }`
          : ''
      }`
    : null

  const closePalette = () => {
    setQuery('')
    onOpenChange(false)
  }

  const runAction = (action: () => void) => {
    hapticTap()
    closePalette()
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
  const showReadingToggles = isBibleMode || isReadRoute || isSearching

  const bibleAndStudyGroup = (
    <CommandGroup heading={isBibleMode ? 'Bible & Study' : 'Bible'}>
      {(!isBibleReaderRoute || isSearching) && (
        <CommandItem
          value="Bible Reader scripture open read"
          onSelect={() => runAction(() => void navigate({ to: '/bible' }))}
        >
          <BookMarked className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>{isBibleMode ? 'Bible Reader' : 'Open Bible Reader'}</span>
          <CommandShortcut>Bible</CommandShortcut>
        </CommandItem>
      )}
      {(pathname !== '/bible/browse' || isSearching) && (
        <CommandItem
          value="Bible Books browse chapters testament"
          onSelect={() => runAction(() => void navigate({ to: '/bible/browse' }))}
        >
          <Library className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Browse Books</span>
          <CommandShortcut>Bible</CommandShortcut>
        </CommandItem>
      )}
      {(pathname !== '/bible/search' || isSearching) && (
        <CommandItem
          value="Bible Search keyword semantic meaning"
          onSelect={() => runAction(() => void navigate({ to: '/bible/search' }))}
        >
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Search Bible</span>
          <CommandShortcut>Bible</CommandShortcut>
        </CommandItem>
      )}
      {!isPublicMode && (isBibleMode || isSearching) && (
        <>
          {(pathname !== '/bible/bookmarks' || isSearching) && (
            <CommandItem
              value="Bookmarks saved chapters verses"
              onSelect={() => runAction(() => void navigate({ to: '/bible/bookmarks' }))}
            >
              <Bookmark className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Bookmarks</span>
              <CommandShortcut>Study</CommandShortcut>
            </CommandItem>
          )}
          {(pathname !== '/bible/highlights' || isSearching) && (
            <CommandItem
              value="Highlights tagged verses categories"
              onSelect={() => runAction(() => void navigate({ to: '/bible/highlights' }))}
            >
              <Highlighter
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Highlights</span>
              <CommandShortcut>Study</CommandShortcut>
            </CommandItem>
          )}
          {(pathname !== '/bible/notes' || isSearching) && (
            <CommandItem
              value="Margin Notes study notes journal"
              onSelect={() => runAction(() => void navigate({ to: '/bible/notes' }))}
            >
              <Feather className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Margin Notes</span>
              <CommandShortcut>Study</CommandShortcut>
            </CommandItem>
          )}
          {(pathname !== '/bible/history' || isSearching) && (
            <CommandItem
              value="Reading History recent chapters"
              onSelect={() => runAction(() => void navigate({ to: '/bible/history' }))}
            >
              <History className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Reading History</span>
              <CommandShortcut>Study</CommandShortcut>
            </CommandItem>
          )}
        </>
      )}
    </CommandGroup>
  )

  const dailyDevoGroup = !isPublicMode && (
    <CommandGroup heading={isBibleMode ? 'Daily Devo' : 'Daily Practice'}>
      {(!isReadRoute || isSearching) && (
        <CommandItem
          value="Today's Reading daily devo read plan"
          onSelect={() => runAction(() => void navigate({ to: '/read', search: dateSearch }))}
        >
          <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Today’s Reading</span>
          <CommandShortcut>Devo</CommandShortcut>
        </CommandItem>
      )}
      {(!isBibleMode || isSearching) && (!isReflectEditRoute || isSearching) && (
        <CommandItem
          value="Write Edit Today's Reflection journal entry"
          onSelect={() =>
            runAction(() => void navigate({ to: '/reflect/edit', search: dateSearch }))
          }
        >
          <NotebookPen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Write Today’s Reflection</span>
          <CommandShortcut>Action</CommandShortcut>
        </CommandItem>
      )}
      {(!isBibleMode || isSearching) && (!isPrayNewRoute || isSearching) && (
        <CommandItem
          value="New Prayer create add prayer request"
          onSelect={() => runAction(() => void navigate({ to: '/pray/new' }))}
        >
          <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>New Prayer</span>
          <CommandShortcut>Action</CommandShortcut>
        </CommandItem>
      )}
      {(!isReflectRoute || isSearching) && (
        <CommandItem
          value="Reflect journal daily reflection"
          onSelect={() => runAction(() => void navigate({ to: '/reflect', search: dateSearch }))}
        >
          <NotebookPen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Reflect</span>
          <CommandShortcut>Devo</CommandShortcut>
        </CommandItem>
      )}
      {(!isPrayRoute || isSearching) && (
        <CommandItem
          value="Pray prayer list"
          onSelect={() => runAction(() => void navigate({ to: '/pray' }))}
        >
          <HeartHandshake className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Pray</span>
          <CommandShortcut>Devo</CommandShortcut>
        </CommandItem>
      )}
      {(!isBibleMode || isSearching) && (!isReflectArchiveRoute || isSearching) && (
        <CommandItem
          value="Reflection Archive past reflections history"
          onSelect={() => runAction(() => void navigate({ to: '/reflect/archive' }))}
        >
          <Archive className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Reflection Archive</span>
          <CommandShortcut>Devo</CommandShortcut>
        </CommandItem>
      )}
      {(!isBibleMode || isSearching) && (!isLordsPrayerRoute || isSearching) && (
        <CommandItem
          value="The Lord's Prayer guided prayer"
          onSelect={() => runAction(() => void navigate({ to: '/pray/lords-prayer' }))}
        >
          <ScrollText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>The Lord’s Prayer</span>
          <CommandShortcut>Devo</CommandShortcut>
        </CommandItem>
      )}
    </CommandGroup>
  )

  const preferencesGroup = (
    <CommandGroup heading={isBibleMode ? 'Reading & Display' : 'Preferences'}>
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
      {!isPublicMode && showReadingToggles && (
        <>
          <CommandItem
            value="Toggle Red Letters words of Christ Jesus"
            onSelect={() =>
              runAction(
                () => void updateReadingSettings({ redLetters: !readingSettings.redLetters }),
              )
            }
          >
            <Type className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{readingSettings.redLetters ? 'Hide Red Letters' : 'Show Red Letters'}</span>
            <CommandShortcut>{readingSettings.redLetters ? 'On' : 'Off'}</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Toggle Verse Numbers chapter numbers"
            onSelect={() =>
              runAction(
                () =>
                  void updateReadingSettings({
                    showVerseNumbers: !readingSettings.showVerseNumbers,
                  }),
              )
            }
          >
            <Hash className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              {readingSettings.showVerseNumbers ? 'Hide Verse Numbers' : 'Show Verse Numbers'}
            </span>
            <CommandShortcut>{readingSettings.showVerseNumbers ? 'On' : 'Off'}</CommandShortcut>
          </CommandItem>
        </>
      )}
      {!isPublicMode && (
        <>
          <CommandItem
            value={`${nextThemeLabel} appearance dark light mode`}
            onSelect={() => runAction(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span>{nextThemeLabel}</span>
          </CommandItem>
          {theme !== 'system' && (
            <CommandItem
              value="Use System Theme auto appearance"
              onSelect={() => runAction(() => setTheme('system'))}
            >
              <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Use System Theme</span>
            </CommandItem>
          )}
          {(!isSettingsRoute || isSearching) && (
            <CommandItem
              value="Settings preferences appearance audio"
              onSelect={() => runAction(() => void navigate({ to: '/settings' }))}
            >
              <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Settings</span>
            </CommandItem>
          )}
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
        placeholder={
          isBibleMode
            ? 'Jump to a verse, book, or study tool…'
            : 'Jump to a verse, daily practice, or action…'
        }
        aria-label="Command palette search"
      />
      <CommandList>
        {showAudioWidget && (
          <CommandPaletteAudioWidget
            onEnterAmbient={() => runAction(() => audio.enterAmbient())}
          />
        )}

        <CommandEmpty>No matching commands found.</CommandEmpty>

        {(parsedRef || trimmedQuery.length >= 2) && (
          <>
            <CommandGroup heading="Scripture">
              {parsedRef && parsedRefLabel && (
                <CommandItem
                  value={`jump ${trimmedQuery} ${parsedRefLabel}`}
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

              {trimmedQuery.length >= 2 && (
                <CommandItem
                  value={`search bible ${trimmedQuery}`}
                  onSelect={() =>
                    runAction(() => {
                      void navigate({
                        to: '/bible/search',
                        search: { q: trimmedQuery },
                      })
                    })
                  }
                >
                  <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">Search Bible for “{trimmedQuery}”</span>
                </CommandItem>
              )}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        {isBibleMode ? (
          <>
            {bibleAndStudyGroup}
            <CommandSeparator />
            {preferencesGroup}
            {dailyDevoGroup && (
              <>
                <CommandSeparator />
                {dailyDevoGroup}
              </>
            )}
          </>
        ) : (
          <>
            {dailyDevoGroup}
            {dailyDevoGroup && <CommandSeparator />}
            {bibleAndStudyGroup}
            <CommandSeparator />
            {preferencesGroup}
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
