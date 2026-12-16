import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface PrayerFormFieldsProps {
  title: string
  body: string
  onTitleChange: (value: string) => void
  onBodyChange: (value: string) => void
  autoFocusTitle?: boolean
  autoFocusBody?: boolean
  bodyPlaceholder?: string
  layout?: 'autoGrow' | 'fillHeight'
}

export function PrayerFormFields({
  title,
  body,
  onTitleChange,
  onBodyChange,
  autoFocusTitle = false,
  autoFocusBody = false,
  bodyPlaceholder = 'Write your prayer…',
  layout = 'autoGrow',
}: PrayerFormFieldsProps) {
  const isFill = layout === 'fillHeight'

  return (
    <div className={cn(isFill && 'flex min-h-0 flex-1 flex-col')}>
      <Input
        placeholder="Title"
        aria-label="Prayer title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        required
        className={cn(
          'relative h-auto rounded-b-none border-b-0 py-2.5 font-serif text-xl font-medium leading-snug text-foreground focus-visible:z-10 sm:text-xl',
          isFill && 'bg-card',
        )}
        autoFocus={autoFocusTitle}
      />

      <MarkdownEditor
        variant="rich"
        value={body}
        onChange={onBodyChange}
        placeholder={bodyPlaceholder}
        autoFocus={autoFocusBody}
        fillHeight={isFill}
        overflowFadeClassName={isFill ? 'from-card via-card/85' : 'from-background via-background/85'}
        className={cn(
          'relative rounded-t-none focus-within:z-10',
          isFill ? 'bg-card' : 'min-h-[140px]',
        )}
      />
    </div>
  )
}
