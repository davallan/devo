export interface PrayerSection {
  verse: string
  theme: string
  prompt: string
}

export const LORDS_PRAYER_SECTIONS: PrayerSection[] = [
  {
    verse: '“Our Father in heaven,',
    theme: 'Adoption & Access',
    prompt:
      'Praise God that through Christ you are welcomed into His family—not as a stranger, but as a beloved child. Draw near with confidence, reverence, and gratitude for His fatherly care.',
  },
  {
    verse: 'hallowed be Your name.',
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
    verse: 'Your will be done, on earth as it is in heaven.',
    theme: 'Obedience & Reliance',
    prompt:
      'Ask for clarity in God’s Word and the Spirit’s strength to obey what He commands, trusting His wisdom in every circumstance just as heaven obeys Him gladly.',
  },
  {
    verse: 'Give us this day our daily bread.',
    theme: 'Dependence & Generosity',
    prompt:
      'Bring your physical, emotional, and material needs before God, acknowledging that every good gift comes from His hand. Pray for wisdom for leaders and a generous heart toward those in need.',
  },
  {
    verse: 'And forgive us our debts, as we also have forgiven our debtors.',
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
    verse: 'but deliver us from the evil one.”',
    theme: 'Protection & Hope',
    prompt:
      'Pray for God’s protection over your heart, family, and church against spiritual harm, resting in His faithfulness and the sure hope of Christ’s return.',
  },
]
