import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  AudioWaveform,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Feather,
  GitBranch,
  Headphones,
  HeartHandshake,
  Highlighter,
  Image as ImageIcon,
  NotebookPen,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { useAuth } from '@/contexts/auth-context'
import { hapticTap } from '@/lib/haptics'
import { markWelcomeSeen } from '@/lib/welcomeVisit'
import { cn } from '@/lib/utils'

type ShowcaseTab = 'read' | 'reflect' | 'pray'

const SHOWCASE_OPTIONS: ReadonlyArray<SegmentedControlOption<ShowcaseTab>> = [
  { value: 'read', label: 'Read', icon: BookOpen },
  { value: 'reflect', label: 'Reflect', icon: NotebookPen },
  { value: 'pray', label: 'Pray', icon: HeartHandshake },
]

interface AccountFeature {
  icon: typeof Highlighter
  title: string
  description: string
  badge?: string
}

const ACCOUNT_FEATURES: readonly AccountFeature[] = [
  {
    icon: Highlighter,
    title: 'Highlights, Tags & Bookmarks',
    description:
      'Tap any verse while reading to highlight it, organize passages with custom tags, or bookmark chapters and verses for quick return.',
  },
  {
    icon: Feather,
    title: 'Margin Notes & Verse Quotes',
    description:
      'Keep chapter-by-chapter study notes alongside the Bible and send selected verses directly into your daily reflection or prayer list.',
  },
  {
    icon: Calendar,
    title: 'Custom Reading Plans & Goals',
    description:
      'Combine Old Testament, Psalms & Proverbs, New Testament, Spurgeon’s Morning & Evening, or any Bible book—synced across every device.',
  },
  {
    icon: Headphones,
    title: 'Audio Narrators & Ambient Mode',
    description:
      'Listen to Scripture with your preferred narrator and playback speed, or unwind in full-screen Ambient Listening mode.',
  },
  {
    icon: Search,
    title: 'Offline Bible & Meaning Search',
    description:
      'Download the Berean Standard Bible once for instant offline reading and private, on-device search by keyword or topic.',
  },
  {
    icon: ImageIcon,
    title: 'Verse of the Day & Verse Images',
    description:
      'Open each day with an offline Verse of the Day overlay and create shareable Scripture images styled in Devo’s reading themes.',
  },
  {
    icon: Clock,
    title: 'Interactive Bible Timeline',
    description:
      'Trace 450 biblical events on a time-scaled visual timeline across 8 eras, with on-device meaning search to map themes across Scripture.',
    badge: 'Beta',
  },
  {
    icon: GitBranch,
    title: 'Bible Graph: People & Places',
    description:
      'Explore connected people, family trees, places, and historical events right beside every chapter—available as an optional add-on.',
    badge: 'Beta',
  },
]

const RHYTHM_PILLARS = [
  {
    icon: BookOpen,
    title: 'Read',
    description:
      'Follow a calm, structured daily reading schedule—or read freely through the full Berean Standard Bible with clean typography.',
  },
  {
    icon: NotebookPen,
    title: 'Reflect',
    description:
      'Capture what stood out from today’s Scripture in a private, auto-saving daily journal with a searchable archive and calendar view.',
  },
  {
    icon: HeartHandshake,
    title: 'Pray',
    description:
      'Keep an ordered personal prayer list for the people and requests on your heart, and pray through the Lord’s Prayer step by step.',
  },
] as const

const WELCOME_FAQS = [
  {
    question: 'Why do you use the Berean Standard Bible (BSB)?',
    answer:
      'The Berean Standard Bible is a clear, readable, modern English translation dedicated to the public domain (CC0 1.0) for free use. Because it has no restrictive licensing, Devo can store the full Bible on your device for offline reading and build features directly around the text—like instant on-device keyword and meaning search, audio narration, verse highlights, and shareable verse images—while staying completely free and ad-free.',
    defaultOpen: true,
  },
  {
    question: 'Do I need an account to use Devo?',
    answer:
      'No—you can read today’s passages and browse the full Bible without signing in. Creating a free account keeps your reflections, prayer lists, highlights, bookmarks, margin notes, and reading plans private to you and synced across your devices.',
    defaultOpen: false,
  },
  {
    question: 'Can I install Devo on my phone or read offline?',
    answer:
      'Yes. You can add Devo to your phone’s home screen right from your browser for a full-screen app experience. Enable the Offline Bible add-on in Settings once to download the Berean Standard Bible for fast offline reading and search.',
    defaultOpen: false,
  },
  {
    question: 'What does the “15” in devo15 mean?',
    answer:
      'It stands for a simple, sustainable 15-minute daily rhythm: about 5 minutes to Read Scripture, 5 minutes to Reflect in your journal, and 5 minutes to Pray. The three progress rings in the header gently track each part—and you can adjust your daily goal anytime in Settings.',
    defaultOpen: false,
  },
] as const

function DailyRhythmPreview({ tab }: { tab: ShowcaseTab }) {
  if (tab === 'read') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
              Today’s Reading
            </p>
            <h3 className="font-serif text-lg font-semibold text-foreground">Psalm 23</h3>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/70 px-2 py-1">
              <Bookmark className="h-3 w-3 fill-current text-primary" aria-hidden="true" />
              <span>Saved</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/70 px-2 py-1">
              <Headphones className="h-3 w-3 text-primary" aria-hidden="true" />
              <span>Listen</span>
            </span>
          </div>
        </div>

        <div className="bible-passage space-y-2.5 text-sm leading-relaxed">
          <p className="!mb-0">
            <span className="verse-num">1</span>The LORD is my shepherd; I shall not want.{' '}
            <span className="verse-num">2</span>
            <span data-highlight="true">
              He makes me lie down in green pastures; He leads me beside quiet waters.
            </span>{' '}
            <span className="verse-num">3</span>He restores my soul; He guides me in the paths of
            righteousness for the sake of His name.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              <Tag className="h-2.5 w-2.5 text-primary" aria-hidden="true" />
              <span>Peace</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 px-2.5 py-0.5 text-[11px] text-muted-foreground">
              <AudioWaveform className="h-2.5 w-2.5 text-primary" aria-hidden="true" />
              <span>Audio · 1×</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Progress synced</span>
          </span>
        </div>
      </div>
    )
  }

  if (tab === 'reflect') {
    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
              Daily Journal
            </p>
            <h3 className="font-serif text-lg font-semibold text-foreground">
              Learning to Rest in Quiet Waters
            </h3>
          </div>
          <Badge variant="secondary" className="shrink-0 text-[11px]">
            Auto-saved
          </Badge>
        </div>

        <div className="space-y-3 font-reading text-sm leading-relaxed text-foreground">
          <blockquote className="border-l-2 border-primary/50 pl-3 italic text-muted-foreground">
            “He makes me lie down in green pastures; He leads me beside quiet waters.”
            <span className="mt-1 block not-italic font-sans text-xs font-medium text-primary">
              — Psalm 23:2
            </span>
          </blockquote>
          <p>
            Notice how rest is not something I have to manufacture on my own—the Shepherd leads me
            there. Today I want to slow down before rushing into my checklist.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="flex items-center gap-1" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-primary" />
              <span className="h-2 w-2 rounded-full bg-primary" />
              <span className="h-2 w-2 rounded-full bg-primary/40" />
              <span className="h-2 w-2 rounded-full bg-primary" />
            </span>
            <span>Searchable archive &amp; calendar history</span>
          </span>
          <span className="font-medium text-foreground">Private to you</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
            Prayer List
          </p>
          <h3 className="font-serif text-lg font-semibold text-foreground">
            Wisdom &amp; Peace for the Week
          </h3>
        </div>
      </div>

      <div className="space-y-2.5 font-reading text-sm leading-relaxed text-foreground">
        <p>
          Lord, steady my heart for the conversations ahead this week. Give me patience to listen
          well, gratitude for Your daily provision, and courage to walk in peace.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Includes guided Lord’s Prayer</span>
        </span>
        <span className="font-medium text-foreground">Private to you</span>
      </div>
    </div>
  )
}

function FaqDisclosureItem({
  question,
  answer,
  defaultOpen = false,
}: {
  question: string
  answer: string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <details
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
      className="faq-disclosure group"
    >
      <summary
        onClick={() => hapticTap()}
        className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 text-left font-serif text-base font-semibold leading-snug text-foreground transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 sm:py-4"
      >
        <ChevronRight
          className="h-4 w-4 shrink-0 text-primary transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        <span>{question}</span>
      </summary>
      <div className="px-4 pb-4 pl-[2.625rem] text-sm leading-relaxed text-muted-foreground sm:px-5 sm:pb-4.5 sm:pl-[2.875rem]">
        <p>{answer}</p>
      </div>
    </details>
  )
}

export function WelcomePage() {
  const { isPublicMode } = useAuth()
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('read')

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'Welcome | Devo'
    return () => {
      document.title = previousTitle
    }
  }, [])

  return (
    <div className="space-y-10 py-2 sm:space-y-12 sm:py-4">
      {/* Hero */}
      <section className="space-y-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-border/80 bg-card/90 shadow-xs">
          <DevoLogo className="h-10 w-10" />
        </div>

        <div className="mx-auto max-w-xl space-y-3">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
            Daily Word · Reflection · Prayer
          </p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            A quiet daily rhythm for Scripture, reflection, and prayer.
          </h1>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
            Devo brings your daily Bible reading, personal journal, and prayer list into one calm,
            distraction-free space—designed to keep you rooted in God’s Word every day.
          </p>
        </div>

        {isPublicMode ? (
          <div className="space-y-3 pt-1">
            <div className="flex flex-col items-center justify-center gap-2.5 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto"
                onClick={() => {
                  hapticTap()
                  markWelcomeSeen()
                }}
              >
                <Link to="/auth" search={{ mode: 'signup' }}>
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
                onClick={() => {
                  hapticTap()
                  markWelcomeSeen()
                }}
              >
                <Link to="/read">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>Try Today’s Reading</span>
                </Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Free, private, and ad-free. Already have an account?{' '}
              <Link
                to="/auth"
                search={{ mode: 'signin' }}
                onClick={() => {
                  hapticTap()
                  markWelcomeSeen()
                }}
                className="rounded font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Sign in
              </Link>
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2.5 pt-1 sm:flex-row">
            <Button asChild size="lg" className="w-full sm:w-auto" onClick={() => hapticTap()}>
              <Link to="/read">
                <span>Go to Today’s Reading</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => hapticTap()}
            >
              <Link to="/bible">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>Open Bible</span>
              </Link>
            </Button>
          </div>
        )}
      </section>

      {/* Interactive Daily Rhythm Showcase */}
      <section className="space-y-4">
        <div className="space-y-1 text-center">
          <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Three simple steps, every day
          </h2>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Explore how Read, Reflect, and Pray work together with gentle daily goal rings.
          </p>
        </div>

        <div className="mx-auto max-w-xs">
          <SegmentedControl
            ariaLabel="Explore Devo pillars"
            options={SHOWCASE_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
          />
        </div>

        <Card className="overflow-hidden border-primary/20 bg-card/95 shadow-sm">
          <CardContent className="p-4 sm:p-6">
            <DailyRhythmPreview tab={activeTab} />
          </CardContent>
        </Card>

        <ul role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {RHYTHM_PILLARS.map(({ icon: Icon, title, description }) => {
            const tabId = title.toLowerCase() as ShowcaseTab
            const isSelected = activeTab === tabId
            return (
              <li key={title}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    hapticTap()
                    setActiveTab(tabId)
                  }}
                  className={cn(
                    'flex h-full w-full cursor-pointer flex-col gap-2 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary/45 bg-primary/[0.06]'
                      : 'border-border/80 bg-card/80 hover:bg-accent/40',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                        isSelected
                          ? 'bg-primary/15 text-primary'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="font-serif text-base font-semibold text-foreground">
                      {title}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Authenticated Features Grid */}
      <section className="space-y-4">
        <div className="space-y-1 text-center">
          <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Everything included with a free account
          </h2>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Reading Scripture is open to everyone—signing up unlocks personal study tools and
            automatic cloud sync.
          </p>
        </div>

        <ul role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ACCOUNT_FEATURES.map(({ icon: Icon, title, description, badge }) => (
            <li key={title}>
              <Card className="h-full bg-card/85">
                <CardContent className="flex h-full items-start gap-3.5 p-4">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-serif text-base font-semibold leading-snug text-foreground">
                        {title}
                      </h3>
                      {badge && (
                        <Badge
                          variant="outline"
                          className="border-primary/35 bg-primary/5 px-1.5 py-0 text-[10px] font-medium text-primary"
                        >
                          {badge}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      {/* Questions & Answers */}
      <section aria-labelledby="welcome-faq-heading" className="space-y-4">
        <div className="space-y-1 text-center">
          <h2
            id="welcome-faq-heading"
            className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
          >
            Questions &amp; answers
          </h2>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            A bit more about the 15-minute rhythm, our Bible translation, and how Devo works.
          </p>
        </div>

        <Card className="overflow-hidden bg-card/85">
          <CardContent className="divide-y divide-border/70 p-0">
            {WELCOME_FAQS.map((item) => (
              <FaqDisclosureItem
                key={item.question}
                question={item.question}
                answer={item.answer}
                defaultOpen={item.defaultOpen}
              />
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Scripture Quote */}
      <figure className="mx-auto max-w-lg space-y-2.5 py-2 text-center">
        <blockquote className="font-reading text-lg leading-relaxed text-foreground sm:text-xl">
          <p>“Your word is a lamp to my feet and a light to my path.”</p>
        </blockquote>
        <figcaption className="text-sm font-medium text-primary">
          — <cite className="not-italic">Psalm 119:105</cite> (BSB)
        </figcaption>
      </figure>

      {/* Final Sign-Up CTA */}
      {isPublicMode && (
        <section>
          <Card className="border-primary/25 bg-primary/[0.05]">
            <CardContent className="flex flex-col items-center gap-4 px-5 py-7 text-center sm:px-8">
              <div className="space-y-1.5">
                <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Start your daily practice today
                </h2>
                <p className="mx-auto max-w-md text-sm text-muted-foreground">
                  Create a free account in seconds to save your reading plan, reflections, prayers,
                  highlights, and notes across all your devices.
                </p>
              </div>
              <div className="flex w-full flex-col items-center justify-center gap-2.5 sm:w-auto sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={() => {
                    hapticTap()
                    markWelcomeSeen()
                  }}
                >
                  <Link to="/auth" search={{ mode: 'signup' }}>
                    <span>Create Free Account</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={() => {
                    hapticTap()
                    markWelcomeSeen()
                  }}
                >
                  <Link to="/bible">
                    <span>Browse the Bible</span>
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {/* Footer */}
      <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border/60 pt-5 text-xs text-muted-foreground">
        <Link
          to="/privacy"
          className="rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Privacy Policy
        </Link>
        <Link
          to="/terms"
          className="rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Terms of Use
        </Link>
        <Link
          to="/copyright"
          className="rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Copyright &amp; Attribution
        </Link>
      </footer>
    </div>
  )
}
