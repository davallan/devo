import { useEffect, useMemo, useRef } from 'react'
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  type QuoteNode,
} from '@lexical/rich-text'
import {
  applyFormat$,
  applyListType$,
  convertSelectionToNode$,
  createRootEditorSubscription$,
  currentBlockType$,
  currentFormat$,
  currentListType$,
  activeEditor$,
  headingsPlugin,
  IS_BOLD,
  IS_ITALIC,
  listsPlugin,
  markdownShortcutPlugin,
  MDXEditor,
  type MDXEditorMethods,
  quotePlugin,
  realmPlugin,
  toolbarPlugin,
  useCellValue,
  usePublisher,
} from '@mdxeditor/editor'
import {
  $createParagraphNode,
  $getSelection,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  type LexicalNode,
} from 'lexical'
import { Bold, Heading1, Heading2, Heading3, Italic, List, Quote } from 'lucide-react'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function findQuoteParent(node: LexicalNode | null): QuoteNode | null {
  let current: LexicalNode | null = node
  while (current) {
    if ($isQuoteNode(current)) return current
    current = current.getParent()
  }
  return null
}

function isAtStartOfQuote(anchorNode: LexicalNode, offset: number, quoteNode: QuoteNode): boolean {
  if (offset !== 0) return false
  let current: LexicalNode | null = anchorNode
  while (current && current !== quoteNode) {
    if (current.getPreviousSibling() !== null) return false
    current = current.getParent()
  }
  return current === quoteNode
}

function isAtEndOfQuote(anchorNode: LexicalNode, offset: number, quoteNode: QuoteNode): boolean {
  if ($isTextNode(anchorNode)) {
    if (offset < anchorNode.getTextContentSize()) return false
  } else if ($isParagraphNode(anchorNode) || $isQuoteNode(anchorNode)) {
    if (offset < anchorNode.getChildrenSize()) return false
  }

  let current: LexicalNode | null = anchorNode
  while (current && current !== quoteNode) {
    if (current.getNextSibling() !== null) return false
    current = current.getParent()
  }
  return current === quoteNode
}

const quoteBreakoutPlugin = realmPlugin({
  init(realm) {
    realm.pub(createRootEditorSubscription$, (editor) => {
      return editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          if (event?.shiftKey) return false

          const selection = $getSelection()
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return false
          }

          const anchorNode = selection.anchor.getNode()
          const quoteNode = findQuoteParent(anchorNode)
          if (!quoteNode) return false

          // Empty quote: convert directly to a normal paragraph
          if (quoteNode.getTextContent().trim() === '') {
            event?.preventDefault()
            const paragraph = $createParagraphNode()
            quoteNode.replace(paragraph)
            paragraph.select()
            return true
          }

          // Empty paragraph inside a quote (e.g. from loaded markdown): exit the quote
          let parentParagraph: LexicalNode | null = anchorNode
          while (parentParagraph && parentParagraph !== quoteNode && !$isParagraphNode(parentParagraph)) {
            parentParagraph = parentParagraph.getParent()
          }
          if ($isParagraphNode(parentParagraph) && parentParagraph.getTextContent().trim() === '') {
            event?.preventDefault()
            parentParagraph.remove()
            const paragraph = $createParagraphNode()
            quoteNode.insertAfter(paragraph)
            paragraph.select()
            return true
          }

          // Pressing Enter at the very start of a quote inserts a normal line above it
          if (isAtStartOfQuote(anchorNode, selection.anchor.offset, quoteNode)) {
            event?.preventDefault()
            const paragraph = $createParagraphNode()
            quoteNode.insertBefore(paragraph)
            return true
          }

          // Pressing Enter at the end of a quote breaks out to a normal paragraph below
          if (isAtEndOfQuote(anchorNode, selection.anchor.offset, quoteNode)) {
            event?.preventDefault()
            const lastChild = quoteNode.getLastChild()
            if ($isLineBreakNode(lastChild)) {
              lastChild.remove()
            }
            const paragraph = $createParagraphNode()
            quoteNode.insertAfter(paragraph)
            paragraph.select()
            return true
          }

          return false
        },
        COMMAND_PRIORITY_HIGH,
      )
    })
  },
})

export interface MarkdownEditorProps {
  value: string
  onChange: (markdown: string) => void
  variant?: 'basic' | 'rich'
  placeholder?: string
  autoFocus?: boolean
  fillHeight?: boolean
  persistentToolbar?: boolean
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
          ? 'bg-background text-primary shadow-xs'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function EditorToolbar() {
  const activeEditor = useCellValue(activeEditor$)
  const currentBlockType = useCellValue(currentBlockType$)
  const convertSelectionToNode = usePublisher(convertSelectionToNode$)
  const currentFormat = useCellValue(currentFormat$)
  const applyFormat = usePublisher(applyFormat$)
  const currentListType = useCellValue(currentListType$)
  const applyListType = usePublisher(applyListType$)

  const isBullet = currentListType === 'bullet'
  const isQuote = currentBlockType === 'quote'

  const handleToggleQuote = () => {
    if (!activeEditor) return

    activeEditor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return

      if (isQuote) {
        const quoteNodes = new Set<QuoteNode>()
        const selectedParagraphs = new Set<LexicalNode>()

        if (selection.isCollapsed()) {
          const anchorNode = selection.anchor.getNode()
          const quote = findQuoteParent(anchorNode)
          if (quote) quoteNodes.add(quote)
          let p: LexicalNode | null = anchorNode
          while (p && p !== quote && !$isParagraphNode(p)) {
            p = p.getParent()
          }
          if (p && $isParagraphNode(p)) selectedParagraphs.add(p)
        } else {
          const isBackward = selection.isBackward()
          const endPoint = isBackward ? selection.anchor : selection.focus
          const endBlock = endPoint.getNode().getTopLevelElement()
          const skipEndBlock = endPoint.offset === 0 && endBlock !== null

          for (const node of selection.getNodes()) {
            const topLevel = node.getTopLevelElement()
            if (skipEndBlock && topLevel === endBlock && node !== endPoint.getNode()) {
              continue
            }
            const quote = findQuoteParent(node)
            if (quote) quoteNodes.add(quote)
            let p: LexicalNode | null = node
            while (p && p !== quote && !$isParagraphNode(p)) {
              p = p.getParent()
            }
            if (p && $isParagraphNode(p)) selectedParagraphs.add(p)
          }
        }

        for (const quote of quoteNodes) {
          const children = quote.getChildren()
          if (children.length === 0) {
            const paragraph = $createParagraphNode()
            quote.replace(paragraph)
            paragraph.select()
          } else if (children.every((child) => $isParagraphNode(child))) {
            const anyUnselected = children.some((child) => !selectedParagraphs.has(child))
            if (!anyUnselected || selectedParagraphs.size === 0) {
              const firstChild = children[0]
              for (const child of children) {
                quote.insertBefore(child)
              }
              quote.remove()
              if (selection.anchor.getNode() === quote) {
                firstChild.selectEnd()
              }
            } else {
              // Split quote around only the selected paragraph(s) so surrounding quoted lines stay intact
              let currentQuote: QuoteNode | null = null
              for (const child of children) {
                if (selectedParagraphs.has(child)) {
                  quote.insertBefore(child)
                  currentQuote = null
                } else {
                  if (!currentQuote) {
                    currentQuote = $createQuoteNode()
                    quote.insertBefore(currentQuote)
                  }
                  currentQuote.append(child)
                }
              }
              quote.remove()
            }
          } else {
            quote.replace($createParagraphNode(), true)
          }
        }
        return
      }

      // Wrap selected top-level blocks in a QuoteNode containing ParagraphNode(s)
      // so MDXEditor exports valid `blockquote > paragraph` markdown on save.
      const topLevelBlocks = new Set<LexicalNode>()
      if (selection.isCollapsed()) {
        const topLevel = selection.anchor.getNode().getTopLevelElement()
        if (topLevel && !findQuoteParent(topLevel)) {
          topLevelBlocks.add(topLevel)
        }
      } else {
        const isBackward = selection.isBackward()
        const startPoint = isBackward ? selection.focus : selection.anchor
        const endPoint = isBackward ? selection.anchor : selection.focus
        const startBlock = startPoint.getNode().getTopLevelElement()
        const endBlock = endPoint.getNode().getTopLevelElement()
        const skipEndBlock =
          endPoint.offset === 0 && endBlock !== null && endBlock !== startBlock

        for (const node of selection.getNodes()) {
          const topLevel = node.getTopLevelElement()
          if (!topLevel || findQuoteParent(topLevel)) continue
          if (skipEndBlock && topLevel === endBlock) continue
          topLevelBlocks.add(topLevel)
        }
      }

      const blocks = Array.from(topLevelBlocks)
      if (blocks.length === 0) return

      const quote = $createQuoteNode()
      blocks[0].insertBefore(quote)
      for (const block of blocks) {
        if ($isHeadingNode(block)) {
          const paragraph = $createParagraphNode()
          block.replace(paragraph, true)
          quote.append(paragraph)
        } else if ($isParagraphNode(block)) {
          quote.append(block)
        } else {
          const paragraph = $createParagraphNode()
          block.replace(paragraph, true)
          quote.append(paragraph)
        }
      }
    })
    setTimeout(() => {
      activeEditor.focus()
    })
  }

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

      <ToolbarIconButton
        active={isQuote}
        label="Quote"
        onClick={handleToggleQuote}
      >
        <Quote className="h-3.5 w-3.5" />
      </ToolbarIconButton>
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
  placeholder,
  autoFocus = false,
  fillHeight = false,
  persistentToolbar = false,
  className,
}: MarkdownEditorProps) {
  const editorRef = useRef<MDXEditorMethods | null>(null)
  const lastEmittedRef = useRef(value)

  useEffect(() => {
    if (value === lastEmittedRef.current) return
    lastEmittedRef.current = value
    const editor = editorRef.current
    if (editor && editor.getMarkdown() !== value) {
      editor.setMarkdown(value)
    }
  }, [value])

  const plugins = useMemo(
    () => [
      quotePlugin(),
      quoteBreakoutPlugin(),
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3] }),
      listsPlugin(),
      markdownShortcutPlugin(),
      toolbarPlugin({
        toolbarPosition: 'bottom',
        toolbarClassName: 'devo-mdx-toolbar',
        toolbarContents: () => <EditorToolbar />,
      }),
    ],
    [],
  )

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    if (target.closest('.devo-mdx-toolbar')) return
    if (target.closest('[contenteditable="true"]')) return
    editorRef.current?.focus()
  }

  return (
    <div
      onClick={handleContainerClick}
      className={cn(
        'devo-mdx-editor relative flex flex-col overflow-hidden rounded-lg border border-input bg-background focus-within:outline-none focus-within:border-ring/50 focus-within:ring-1 focus-within:ring-inset focus-within:ring-ring/35 cursor-text',
        fillHeight ? 'min-h-0 flex-1' : 'min-h-[160px]',
        persistentToolbar && 'devo-mdx-toolbar-persistent',
        className,
      )}
    >
      <MDXEditor
        ref={editorRef}
        markdown={value}
        onChange={(nextMarkdown, initialMarkdownNormalize) => {
          if (initialMarkdownNormalize) return
          lastEmittedRef.current = nextMarkdown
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
