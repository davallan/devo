import { MarkdownEditor } from '@/components/shared/MarkdownEditor'
import { Input, InputGroup } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface TitledMarkdownFieldsProps {
  title: string
  body: string
  onTitleChange: (value: string) => void
  onBodyChange: (value: string) => void
  titleName: string
  titleAriaLabel: string
  titlePlaceholder?: string
  titleRequired?: boolean
  bodyPlaceholder: string
  autoFocusTitle?: boolean
  autoFocusBody?: boolean
  layout?: 'autoGrow' | 'fillHeight'
  minBodyHeightClassName?: string
}

/**
 * Grouped title input and rich markdown editor shared across titled form entries
 * such as prayers and daily reflections.
 */
export function TitledMarkdownFields({
  title,
  body,
  onTitleChange,
  onBodyChange,
  titleName,
  titleAriaLabel,
  titlePlaceholder = 'Title',
  titleRequired = false,
  bodyPlaceholder,
  autoFocusTitle = false,
  autoFocusBody = false,
  layout = 'autoGrow',
  minBodyHeightClassName = 'min-h-[140px]',
}: TitledMarkdownFieldsProps) {
  const isFill = layout === 'fillHeight'

  return (
    <InputGroup className={cn(isFill && 'flex min-h-0 flex-1 flex-col bg-card')}>
      <Input
        type="search"
        inputMode="text"
        enterKeyHint="next"
        name={titleName}
        placeholder={titlePlaceholder}
        aria-label={titleAriaLabel}
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        required={titleRequired}
        autoComplete="off"
        autoCapitalize="sentences"
        spellCheck
        data-1p-ignore="true"
        data-lpignore="true"
        data-bwignore="true"
        data-form-type="other"
        className="h-auto rounded-none border-0 bg-transparent py-2.5 font-serif text-xl font-medium leading-snug text-foreground focus-visible:border-transparent focus-visible:ring-0 sm:text-xl [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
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
          !isFill && minBodyHeightClassName,
        )}
      />
    </InputGroup>
  )
}
