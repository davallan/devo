import { BookOpen, HeartHandshake, NotebookPen } from 'lucide-react'

export const PRIMARY_NAV_ITEMS = [
  { to: '/read', label: 'Read', icon: BookOpen },
  { to: '/reflect', label: 'Reflect', icon: NotebookPen },
  { to: '/pray', label: 'Pray', icon: HeartHandshake },
] as const
