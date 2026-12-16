import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface PrayerFormFieldsProps {
  title: string
  body: string
  onTitleChange: (value: string) => void
  onBodyChange: (value: string) => void
  autoFocusTitle?: boolean
  bodyPlaceholder?: string
  layout?: 'autoGrow' | 'fillHeight'
}

export function PrayerFormFields({
  title,
  body,
  onTitleChange,
  onBodyChange,
  autoFocusTitle = false,
  bodyPlaceholder = 'Write your prayer…',
  layout = 'autoGrow',
}: PrayerFormFieldsProps) {
  const isFill = layout === 'fillHeight'

  return (
    <div className={cn('flex flex-col', isFill ? '-mx-3 min-h-0 flex-1' : '-mx-4 sm:-mx-5')}>
      <Input
        placeholder="Title"
        aria-label="Prayer title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        required
        className={cn(
          'relative h-auto rounded-none border-x-0 border-b-0 py-2.5 font-serif text-xl font-medium leading-snug text-foreground focus-visible:z-10 sm:text-xl',
          isFill
            ? 'bg-card'
            : '-mt-4 rounded-t-xl border-t-0 border-b bg-transparent px-4 focus-visible:ring-0 sm:-mt-5 sm:px-5',
        )}
        autoFocus={autoFocusTitle}
      />

      <MarkdownEditor
        variant="basic"
        value={body}
        onChange={onBodyChange}
        placeholder={bodyPlaceholder}
        fillHeight={isFill}
        className={cn(
          'relative rounded-none border-x-0 focus-within:z-10',
          isFill
            ? 'bg-card'
            : 'min-h-[140px] border-t-0 bg-transparent focus-within:ring-0',
        )}
      />
    </div>
  )
}
