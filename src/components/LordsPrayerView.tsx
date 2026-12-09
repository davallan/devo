import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'

interface LordsPrayerViewProps {
  onBack: () => void
}

interface PrayerSection {
  verse: string
  theme: string
  prompt: string
}

const LORDS_PRAYER_SECTIONS: PrayerSection[] = [
  {
    verse: '“Our Father in heaven,',
    theme: 'Adoption & Access',
    prompt:
      'Praise God that through Christ you are welcomed into His family—not as a stranger, but as a beloved child. Draw near with confidence, reverence, and gratitude for His fatherly care.',
  },
  {
    verse: 'hallowed be your name.',
    theme: 'Worship & Reverence',
    prompt:
      'Ask that God’s name would be honored, treasured, and set apart as holy—first in your own heart and obedience, and across your family, church, and world. Surrender any competing idols.',
  },
  {
    verse: 'Your kingdom come,',
    theme: 'Surrender & Mission',
    prompt:
      'Lay down your own self-ruled agenda and submit your day to Christ’s reign. Pray for the gospel to advance locally and globally, and for the church to live as faithful salt and light.',
  },
  {
    verse: 'your will be done, on earth as it is in heaven.',
    theme: 'Obedience & Reliance',
    prompt:
      'Ask for clarity in God’s Word and the Spirit’s strength to obey what He commands, trusting His wisdom in every circumstance just as heaven obeys Him gladly.',
  },
  {
    verse: 'Give us this day our daily bread,',
    theme: 'Dependence & Generosity',
    prompt:
      'Bring your physical, emotional, and material needs before God, acknowledging that every good gift comes from His hand. Pray for wisdom for leaders and a generous heart toward those in need.',
  },
  {
    verse: 'and forgive us our debts, as we also have forgiven our debtors.',
    theme: 'Confession & Mercy',
    prompt:
      'Confess specific sins honestly and receive fresh mercy at the cross. Ask for grace to release bitterness and genuinely forgive those who have wronged you.',
  },
  {
    verse: 'And lead us not into temptation,',
    theme: 'Discernment & Watchfulness',
    prompt:
      'Ask God to guard your steps, sharpen your spiritual discernment, and strengthen your devotion to Christ so you turn away from sin and error.',
  },
  {
    verse: 'but deliver us from evil.”',
    theme: 'Protection & Hope',
    prompt:
      'Pray for God’s protection over your heart, family, and church against spiritual harm, resting in His faithfulness and the sure hope of Christ’s return.',
  },
]

export function LordsPrayerView({ onBack }: LordsPrayerViewProps) {
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            hapticTap()
            onBack()
          }}
          aria-label="Back to prayers"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="font-serif text-xl font-semibold tracking-tight">The Lord’s Prayer</h1>
          <p className="text-xs text-muted-foreground">
            Matthew 6:9–13 (ESV) · A model for daily prayer
          </p>
        </div>
      </div>

      {/* Intro */}
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">
        Jesus gave this prayer not as a script to repeat mechanically, but as a pattern to shape your
        heart. Move slowly through each line, turning it into your own words of praise, surrender,
        dependence, confession, and watchfulness.
      </p>

      {/* Sections */}
      <Card className="overflow-hidden">
        <div className="divide-y divide-border">
          {LORDS_PRAYER_SECTIONS.map((section) => (
            <div key={section.verse} className="space-y-2 px-4 py-4 sm:px-5">
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                  {section.theme}
                </p>
                <p className="font-serif text-lg font-medium leading-snug text-foreground">
                  {section.verse}
                </p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{section.prompt}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex justify-end pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            onBack()
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Prayer List
        </Button>
      </div>
    </div>
  )
}
