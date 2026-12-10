import { AutoGrowTextarea } from '@/components/ui/auto-grow-textarea'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

interface PrayerFormFieldsProps {
  title: string
  body: string
  onTitleChange: (value: string) => void
  onBodyChange: (value: string) => void
  autoFocusTitle?: boolean
  bodyPlaceholder?: string
  rows?: number
  layout?: 'autoGrow' | 'fillHeight'
  titleSize?: 'lg' | 'xl'
}

export function PrayerFormFields({
  title,
  body,
  onTitleChange,
  onBodyChange,
  autoFocusTitle = false,
  bodyPlaceholder = 'Write your prayer… (Markdown supported: **bold**, *italic*, - lists, > quotes)',
  rows = 4,
  layout = 'autoGrow',
  titleSize = 'lg',
}: PrayerFormFieldsProps) {
  const isFill = layout === 'fillHeight'

  return (
    <div className={cn(isFill && 'flex min-h-0 flex-1 flex-col')}>
      <Input
        placeholder="Title (optional)"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        className={cn(
          'relative h-auto rounded-b-none border-b-0 font-serif font-medium focus-visible:z-10',
          titleSize === 'xl' ? 'py-2.5 text-xl' : 'py-2 text-lg',
        )}
        autoFocus={autoFocusTitle}
      />

      {isFill ? (
        <Textarea
          placeholder={bodyPlaceholder}
          value={body}
          onChange={(e) => onBodyChange(e.target.value)}
          className="relative min-h-0 flex-1 resize-none rounded-t-none text-sm leading-relaxed focus-visible:z-10"
        />
      ) : (
        <AutoGrowTextarea
          placeholder={bodyPlaceholder}
          value={body}
          onChange={(e) => onBodyChange(e.target.value)}
          rows={rows}
          className="relative rounded-t-none text-sm leading-relaxed focus-visible:z-10"
        />
      )}
    </div>
  )
}
