import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Bookmark,
  BookMarked,
  BookOpen,
  Feather,
  Hash,
  HeartHandshake,
  Highlighter,
  History,
  Library,
  Monitor,
  Moon,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Sun,
  Type,
} from 'lucide-react'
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
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { parseBibleReferenceQuery } from '@/features/bible/data/bibleBooks'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate()
  const { isPublicMode } = useAuth()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const { theme, setTheme, readingSettings, updateReadingSettings } = usePreferences()
  const audio = usePassageAudio()
  const [query, setQuery] = useState('')

  const dateSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const trimmedQuery = query.trim()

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
        onClose={closePalette}
        placeholder="Jump to a verse, page, or action…"
        aria-label="Command palette search"
      />
      <CommandList>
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

        <CommandGroup heading="Navigate">
          {!isPublicMode && (
            <CommandItem
              value="Today's Reading daily devo read"
              onSelect={() => runAction(() => void navigate({ to: '/read', search: dateSearch }))}
            >
              <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>Today’s Reading</span>
              <CommandShortcut>Devo</CommandShortcut>
            </CommandItem>
          )}
          {!isPublicMode && (
            <CommandItem
              value="Reflect journal daily reflection"
              onSelect={() =>
                runAction(() => void navigate({ to: '/reflect', search: dateSearch }))
              }
            >
              <NotebookPen
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Reflect</span>
              <CommandShortcut>Devo</CommandShortcut>
            </CommandItem>
          )}
          {!isPublicMode && (
            <CommandItem
              value="Pray prayer list"
              onSelect={() => runAction(() => void navigate({ to: '/pray' }))}
            >
              <HeartHandshake
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Pray</span>
              <CommandShortcut>Devo</CommandShortcut>
            </CommandItem>
          )}
          <CommandItem
            value="Bible Reader scripture read"
            onSelect={() => runAction(() => void navigate({ to: '/bible' }))}
          >
            <BookMarked className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Bible Reader</span>
            <CommandShortcut>Bible</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Bible Books browse chapters"
            onSelect={() => runAction(() => void navigate({ to: '/bible/browse' }))}
          >
            <Library className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Bible Books</span>
            <CommandShortcut>Bible</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Bible Search keyword meaning"
            onSelect={() => runAction(() => void navigate({ to: '/bible/search' }))}
          >
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Search Bible</span>
            <CommandShortcut>Bible</CommandShortcut>
          </CommandItem>
          {!isPublicMode && (
            <>
              <CommandItem
                value="Bookmarks saved chapters verses"
                onSelect={() => runAction(() => void navigate({ to: '/bible/bookmarks' }))}
              >
                <Bookmark
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Bookmarks</span>
                <CommandShortcut>Study</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="Highlights tagged verses"
                onSelect={() => runAction(() => void navigate({ to: '/bible/highlights' }))}
              >
                <Highlighter
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Highlights</span>
                <CommandShortcut>Study</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="Margin Notes study notes"
                onSelect={() => runAction(() => void navigate({ to: '/bible/notes' }))}
              >
                <Feather className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Margin Notes</span>
                <CommandShortcut>Study</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="Reading History recent chapters"
                onSelect={() => runAction(() => void navigate({ to: '/bible/history' }))}
              >
                <History className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Reading History</span>
                <CommandShortcut>Study</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="Settings preferences appearance audio"
                onSelect={() => runAction(() => void navigate({ to: '/settings' }))}
              >
                <Settings className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Settings</span>
              </CommandItem>
            </>
          )}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Quick Actions">
          {audio.isOpen && (
            <CommandItem
              value="Audio play pause listen"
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
          )}
          {!isPublicMode && (
            <>
              <CommandItem
                value="New Prayer create add prayer"
                onSelect={() => runAction(() => void navigate({ to: '/pray/new' }))}
              >
                <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>New Prayer</span>
              </CommandItem>
              <CommandItem
                value="Write Edit Today's Reflection journal entry"
                onSelect={() =>
                  runAction(() => void navigate({ to: '/reflect/edit', search: dateSearch }))
                }
              >
                <NotebookPen
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Write Today’s Reflection</span>
              </CommandItem>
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
                <CommandShortcut>
                  {readingSettings.showVerseNumbers ? 'On' : 'Off'}
                </CommandShortcut>
              </CommandItem>
            </>
          )}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
