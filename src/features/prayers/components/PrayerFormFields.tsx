import { TitledMarkdownFields } from '@/components/shared/TitledMarkdownFields'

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
  return (
    <TitledMarkdownFields
      title={title}
      body={body}
      onTitleChange={onTitleChange}
      onBodyChange={onBodyChange}
      titleName="prayer-subject"
      titleAriaLabel="Prayer title"
      titlePlaceholder="Title"
      titleRequired
      bodyPlaceholder={bodyPlaceholder}
      autoFocusTitle={autoFocusTitle}
      autoFocusBody={autoFocusBody}
      layout={layout}
    />
  )
}
