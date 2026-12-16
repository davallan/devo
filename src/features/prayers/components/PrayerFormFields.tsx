import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Input, InputGroup } from '@/components/ui/input'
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
    <InputGroup
      className={cn(
        'divide-y divide-input',
        isFill && 'flex min-h-0 flex-1 flex-col bg-card',
      )}
    >
      <Input
        type="text"
        name="prayer-subject"
        placeholder="Title"
        aria-label="Prayer title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        required
        autoComplete="off"
        autoCapitalize="sentences"
        data-1p-ignore="true"
        data-lpignore="true"
        data-form-type="other"
        className="h-auto rounded-none border-0 bg-transparent py-2.5 font-serif text-xl font-medium leading-snug text-foreground focus-visible:border-transparent focus-visible:ring-0 sm:text-xl"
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
          'rounded-none border-0 bg-transparent focus-within:border-transparent focus-within:ring-0',
          !isFill && 'min-h-[140px]',
        )}
      />
    </InputGroup>
  )
}
