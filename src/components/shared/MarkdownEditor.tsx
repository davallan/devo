import { useMemo } from 'react'
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text'
import {
  applyFormat$,
  applyListType$,
  convertSelectionToNode$,
  currentBlockType$,
  currentFormat$,
  currentListType$,
  headingsPlugin,
  IS_BOLD,
  IS_ITALIC,
  listsPlugin,
  markdownShortcutPlugin,
  MDXEditor,
  quotePlugin,
  toolbarPlugin,
  useCellValue,
  usePublisher,
} from '@mdxeditor/editor'
import { $createParagraphNode } from 'lexical'
import { Bold, Heading1, Heading2, Heading3, Italic, List, Quote } from 'lucide-react'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface MarkdownEditorProps {
  value: string
  onChange: (markdown: string) => void
  variant?: 'basic' | 'rich'
  placeholder?: string
  autoFocus?: boolean
  fillHeight?: boolean
  className?: string
}

const HEADING_OPTIONS = [
  { level: 'h1', label: 'Heading 1', icon: Heading1 },
  { level: 'h2', label: 'Heading 2', icon: Heading2 },
  { level: 'h3', label: 'Heading 3', icon: Heading3 },
] as const

interface ToolbarIconButtonProps {
  active: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}

function ToolbarIconButton({ active, label, onClick, children }: ToolbarIconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => {
        // Keep focus in the editor and keep the mobile keyboard open when tapping formatting icons.
        e.preventDefault()
      }}
      onClick={() => {
        hapticTap()
        onClick()
      }}
      className={cn(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer',
        active
          ? 'bg-muted text-primary'
          : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function EditorToolbar({ isRich }: { isRich: boolean }) {
  const currentBlockType = useCellValue(currentBlockType$)
  const convertSelectionToNode = usePublisher(convertSelectionToNode$)
  const currentFormat = useCellValue(currentFormat$)
  const applyFormat = usePublisher(applyFormat$)
  const currentListType = useCellValue(currentListType$)
  const applyListType = usePublisher(applyListType$)

  const isBullet = currentListType === 'bullet'
  const isQuote = currentBlockType === 'quote'

  return (
    <div
      role="toolbar"
      aria-label="Formatting options"
      className="flex items-center gap-0.5"
    >
      {HEADING_OPTIONS.map(({ level, label, icon: Icon }) => (
        <ToolbarIconButton
          key={level}
          active={currentBlockType === level}
          label={label}
          onClick={() =>
            convertSelectionToNode(() =>
              currentBlockType === level ? $createParagraphNode() : $createHeadingNode(level),
            )
          }
        >
          <Icon className="h-3.5 w-3.5" />
        </ToolbarIconButton>
      ))}

      <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />

      <ToolbarIconButton
        active={(currentFormat & IS_BOLD) !== 0}
        label="Bold"
        onClick={() => applyFormat('bold')}
      >
        <Bold className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        active={(currentFormat & IS_ITALIC) !== 0}
        label="Italic"
        onClick={() => applyFormat('italic')}
      >
        <Italic className="h-3.5 w-3.5" />
      </ToolbarIconButton>

      <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />

      <ToolbarIconButton
        active={isBullet}
        label="Bullet list"
        onClick={() => applyListType(isBullet ? '' : 'bullet')}
      >
        <List className="h-3.5 w-3.5" />
      </ToolbarIconButton>

      {isRich && (
        <ToolbarIconButton
          active={isQuote}
          label="Quote"
          onClick={() =>
            convertSelectionToNode(() => (isQuote ? $createParagraphNode() : $createQuoteNode()))
          }
        >
          <Quote className="h-3.5 w-3.5" />
        </ToolbarIconButton>
      )}
    </div>
  )
}

/**
 * WYSIWYG Markdown editor powered by @mdxeditor/editor with a bottom toolbar shown on focus.
 * - `basic`: 3 heading levels, bold, italic, bullet lists (prayers)
 * - `rich`: adds quotations (reflections)
 */
export function MarkdownEditor({
  value,
  onChange,
  variant = 'basic',
  placeholder,
  autoFocus = false,
  fillHeight = false,
  className,
}: MarkdownEditorProps) {
  const isRich = variant === 'rich'

  const plugins = useMemo(() => {
    const basePlugins = [
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3] }),
      listsPlugin(),
      markdownShortcutPlugin(),
      toolbarPlugin({
        toolbarPosition: 'bottom',
        toolbarClassName: 'devo-mdx-toolbar',
        toolbarContents: () => <EditorToolbar isRich={isRich} />,
      }),
    ]

    return isRich ? [quotePlugin(), ...basePlugins] : basePlugins
  }, [isRich])

  return (
    <div
      className={cn(
        'devo-mdx-editor relative flex flex-col overflow-hidden rounded-lg border border-input bg-background ring-offset-background focus-within:outline-none focus-within:ring-2 focus-within:ring-ring',
        fillHeight ? 'min-h-0 flex-1' : 'min-h-[160px]',
        className,
      )}
    >
      <MDXEditor
        markdown={value}
        onChange={(nextMarkdown, initialMarkdownNormalize) => {
          if (initialMarkdownNormalize) return
          onChange(nextMarkdown)
        }}
        plugins={plugins}
        placeholder={placeholder}
        autoFocus={autoFocus ? { defaultSelection: 'rootEnd' } : false}
        className="flex min-h-0 flex-1 flex-col"
        contentEditableClassName="prayer-markdown font-reading text-base sm:text-sm text-foreground focus:outline-none"
      />
    </div>
  )
}
