import '@mdxeditor/editor/style.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  type QuoteNode,
} from '@lexical/rich-text'
import {
  activeEditor$,
  applyFormat$,
  applyListType$,
  convertSelectionToNode$,
  createRootEditorSubscription$,
  currentBlockType$,
  currentFormat$,
  currentListType$,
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
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  type LexicalNode,
} from 'lexical'
import { Bold, Heading1, Heading2, Heading3, Italic, List, Quote } from 'lucide-react'
import { ScrollOverflowIndicator } from '@/components/shared/ScrollOverflowIndicator'
import {
  parsePastedVerseQuotes,
  type ParsedQuoteBlock,
} from '@/features/bible/lib/verseClipboard'
import { useHasMoreBelow } from '@/hooks/useHasMoreBelow'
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

function getEnclosingQuoteBlock(node: LexicalNode): LexicalNode | null {
  let current: LexicalNode | null = node
  while (current) {
    if ($isParagraphNode(current) && findQuoteParent(current.getParent()) !== null) {
      return current
    }
    current = current.getParent()
  }
  return node.getTopLevelElement()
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
  } else if ($isElementNode(anchorNode)) {
    if (offset < anchorNode.getChildrenSize()) return false
  }

  let current: LexicalNode | null = anchorNode
  while (current && current !== quoteNode) {
    if (current.getNextSibling() !== null) return false
    current = current.getParent()
  }
  return current === quoteNode
}

function $appendFormattedInlineText(paragraph: ReturnType<typeof $createParagraphNode>, text: string): void {
  const lines = text.split(/\r?\n/)
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    if (lineIdx > 0) {
      paragraph.append($createLineBreakNode())
    }
    const line = lines[lineIdx]!
    const boldPattern = /\*\*([^*]+)\*\*/g
    let lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = boldPattern.exec(line)) !== null) {
      if (match.index > lastIndex) {
        paragraph.append($createTextNode(line.slice(lastIndex, match.index)))
      }
      const boldNode = $createTextNode(match[1]!)
      boldNode.toggleFormat('bold')
      paragraph.append(boldNode)
      lastIndex = match.index + match[0].length
    }
    if (lastIndex < line.length) {
      paragraph.append($createTextNode(line.slice(lastIndex)))
    }
  }
}

function $createLexicalQuoteNodes(blocks: ParsedQuoteBlock[]): QuoteNode[] {
  return blocks.map((block) => {
    const quoteNode = $createQuoteNode()
    if (block.paragraphs.length === 1) {
      const p = $createParagraphNode()
      $appendFormattedInlineText(p, block.paragraphs[0]!)
      if (block.attribution) {
        p.append($createLineBreakNode())
        p.append($createTextNode('— '))
        const attrNode = $createTextNode(block.attribution)
        attrNode.toggleFormat('bold')
        p.append(attrNode)
      }
      quoteNode.append(p)
    } else {
      for (const paraText of block.paragraphs) {
        const p = $createParagraphNode()
        $appendFormattedInlineText(p, paraText)
        quoteNode.append(p)
      }
      if (block.attribution) {
        const attrP = $createParagraphNode()
        attrP.append($createTextNode('— '))
        const attrNode = $createTextNode(block.attribution)
        attrNode.toggleFormat('bold')
        attrP.append(attrNode)
        quoteNode.append(attrP)
      }
    }
    return quoteNode
  })
}

function getPasteDataTransfer(event: unknown): DataTransfer | null {
  if (typeof ClipboardEvent !== 'undefined' && event instanceof ClipboardEvent) {
    return event.clipboardData
  }
  if (typeof InputEvent !== 'undefined' && event instanceof InputEvent) {
    return event.dataTransfer
  }
  if (event && typeof event === 'object') {
    if ('clipboardData' in event && event.clipboardData) {
      return event.clipboardData as DataTransfer
    }
    if ('dataTransfer' in event && event.dataTransfer) {
      return event.dataTransfer as DataTransfer
    }
  }
  return null
}

const quoteBreakoutPlugin = realmPlugin({
  init(realm) {
    realm.pub(createRootEditorSubscription$, (editor) => {
      const unregisterEnter = editor.registerCommand(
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
            const followingSiblings = parentParagraph.getNextSiblings()
            parentParagraph.remove()
            const paragraph = $createParagraphNode()
            quoteNode.insertAfter(paragraph)
            if (followingSiblings.length > 0) {
              const trailingQuote = $createQuoteNode()
              for (const sibling of followingSiblings) {
                trailingQuote.append(sibling)
              }
              paragraph.insertAfter(trailingQuote)
            }
            if (quoteNode.getChildrenSize() === 0) {
              quoteNode.remove()
            }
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
            } else if ($isParagraphNode(lastChild)) {
              const nestedLast = lastChild.getLastChild()
              if ($isLineBreakNode(nestedLast)) {
                nestedLast.remove()
              }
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

      const unregisterPaste = editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          const dataTransfer = getPasteDataTransfer(event)
          if (!dataTransfer) return false

          const html = dataTransfer.getData('text/html')
          const plain = dataTransfer.getData('text/plain')
          const quoteBlocks = parsePastedVerseQuotes(html, plain)
          if (!quoteBlocks || quoteBlocks.length === 0) return false

          if (event && typeof event === 'object' && 'preventDefault' in event) {
            ;(event as Event).preventDefault()
          }

          editor.update(
            () => {
              const selection = $getSelection()
              const quoteNodes = $createLexicalQuoteNodes(quoteBlocks)
              const trailingParagraph = $createParagraphNode()

              if (!$isRangeSelection(selection)) {
                const root = $getRoot()
                for (const q of quoteNodes) root.append(q)
                root.append(trailingParagraph)
                trailingParagraph.select()
                return
              }

              if (!selection.isCollapsed()) {
                selection.removeText()
              }

              const anchorNode = selection.anchor.getNode()
              const topLevel = anchorNode.getTopLevelElement()

              if (!topLevel) {
                const root = $getRoot()
                for (const q of quoteNodes) root.append(q)
                root.append(trailingParagraph)
                trailingParagraph.select()
                return
              }

              // Replace an empty top-level paragraph in place; otherwise insert before/after current block.
              if ($isParagraphNode(topLevel) && topLevel.getTextContent().trim() === '') {
                let cursor: LexicalNode = topLevel
                for (const q of quoteNodes) {
                  cursor.insertAfter(q)
                  cursor = q
                }
                cursor.insertAfter(trailingParagraph)
                topLevel.remove()
                trailingParagraph.select()
                return
              }

              let atStart = selection.anchor.offset === 0
              if (atStart) {
                let cur: LexicalNode | null = anchorNode
                while (cur && cur !== topLevel) {
                  if (cur.getPreviousSibling() !== null) {
                    atStart = false
                    break
                  }
                  cur = cur.getParent()
                }
              }

              if (atStart) {
                for (const q of quoteNodes) {
                  topLevel.insertBefore(q)
                }
                return
              }

              let cursor: LexicalNode = topLevel
              for (const q of quoteNodes) {
                cursor.insertAfter(q)
                cursor = q
              }
              cursor.insertAfter(trailingParagraph)
              trailingParagraph.select()
            },
            { tag: PASTE_TAG },
          )
          return true
        },
        COMMAND_PRIORITY_HIGH,
      )

      return () => {
        unregisterEnter()
        unregisterPaste()
      }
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
  overflowFadeClassName?: string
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

function EditorToolbar({ allowQuote = true }: { allowQuote?: boolean }) {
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
          const startPoint = isBackward ? selection.focus : selection.anchor
          const endPoint = isBackward ? selection.anchor : selection.focus
          const startBlock = getEnclosingQuoteBlock(startPoint.getNode())
          const endBlock = getEnclosingQuoteBlock(endPoint.getNode())
          const skipEndBlock =
            endPoint.offset === 0 && endBlock !== null && endBlock !== startBlock

          for (const node of selection.getNodes()) {
            const nodeBlock = getEnclosingQuoteBlock(node)
            if (skipEndBlock && nodeBlock === endBlock) {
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
          } else if (children.some((child) => $isElementNode(child) && !child.isInline())) {
            for (const child of children) {
              quote.insertBefore(child)
            }
            quote.remove()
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
        } else if ($isElementNode(block) && block.getType() === 'list') {
          for (const item of block.getChildren()) {
            if ($isElementNode(item)) {
              const paragraph = $createParagraphNode()
              for (const child of item.getChildren()) {
                paragraph.append(child)
              }
              quote.append(paragraph)
            }
          }
          block.remove()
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

      {allowQuote && (
        <ToolbarIconButton
          active={isQuote}
          label="Quote"
          onClick={handleToggleQuote}
        >
          <Quote className="h-3.5 w-3.5" />
        </ToolbarIconButton>
      )}
    </div>
  )
}

function getCaretRect(selection: Selection, root: HTMLElement): DOMRect | null {
  const { focusNode, focusOffset } = selection
  if (!focusNode || !root.contains(focusNode)) return null

  const range = document.createRange()
  try {
    range.setStart(focusNode, focusOffset)
    range.collapse(true)
  } catch {
    return null
  }

  const rects = range.getClientRects()
  for (let i = rects.length - 1; i >= 0; i--) {
    const rect = rects[i]
    if (rect.height > 0 || rect.top !== 0 || rect.bottom !== 0) {
      return rect
    }
  }

  const bounding = range.getBoundingClientRect()
  if (bounding.height > 0 || bounding.top !== 0 || bounding.bottom !== 0) {
    return bounding
  }

  // Fallback for empty lines (e.g. `<p><br></p>` created after pressing Enter)
  if (focusNode instanceof Element) {
    const child = focusNode.childNodes[focusOffset] ?? focusNode.childNodes[focusOffset - 1]
    if (child instanceof Element) {
      const childRect = child.getBoundingClientRect()
      if (childRect.height > 0 || childRect.top !== 0 || childRect.bottom !== 0) {
        return childRect
      }
    }
    const elRect = focusNode.getBoundingClientRect()
    if (elRect.height > 0) return elRect
  } else if (focusNode.parentElement) {
    const parentRect = focusNode.parentElement.getBoundingClientRect()
    if (parentRect.height > 0) return parentRect
  }

  return null
}

function scrollCaretIntoView(scrollEl: HTMLElement, containerEl: HTMLElement): void {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const caretRect = getCaretRect(selection, scrollEl)
  if (!caretRect) return

  const scrollRect = scrollEl.getBoundingClientRect()
  if (scrollRect.height <= 0) return

  const toolbarEl = containerEl.querySelector<HTMLElement>('.devo-mdx-toolbar')
  const toolbarRect = toolbarEl ? toolbarEl.getBoundingClientRect() : null
  const toolbarOverlap =
    toolbarRect && toolbarRect.height > 0
      ? Math.max(0, scrollRect.bottom - toolbarRect.top)
      : 0

  if (scrollEl.scrollHeight > scrollEl.clientHeight + 1) {
    const maxClearance = Math.max(8, scrollRect.height * 0.45)
    const bottomClearance = Math.min(
      toolbarOverlap > 0 ? toolbarOverlap + 16 : 20,
      maxClearance,
    )
    const topClearance = Math.min(12, maxClearance)
    const safeTop = scrollRect.top + topClearance
    const safeBottom = scrollRect.bottom - bottomClearance

    if (caretRect.bottom > safeBottom) {
      scrollEl.scrollTop += caretRect.bottom - safeBottom
    } else if (caretRect.top < safeTop) {
      scrollEl.scrollTop -= safeTop - caretRect.top
    }
    return
  }

  // Auto-grow layout without internal overflow: keep the caret visible inside the viewport
  const viewportTop = window.visualViewport?.offsetTop ?? 0
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const viewportBottom = viewportTop + viewportHeight
  const windowBottomClearance = Math.max(24, Math.min(toolbarOverlap + 24, 80))
  const windowSafeTop = viewportTop + 24
  const windowSafeBottom = viewportBottom - windowBottomClearance

  if (caretRect.bottom > windowSafeBottom) {
    window.scrollBy({ top: caretRect.bottom - windowSafeBottom })
  } else if (caretRect.top < windowSafeTop) {
    window.scrollBy({ top: caretRect.top - windowSafeTop })
  }
}

/**
 * WYSIWYG Markdown editor powered by @mdxeditor/editor with a bottom toolbar shown on focus.
 * - `basic`: 3 heading levels, bold, italic, bullet lists
 * - `rich`: adds quotations (reflections, prayers, margin notes)
 */
export function MarkdownEditor({
  value,
  onChange,
  variant = 'rich',
  placeholder,
  autoFocus = false,
  fillHeight = false,
  persistentToolbar = false,
  overflowFadeClassName = 'from-background via-background/85',
  className,
}: MarkdownEditorProps) {
  const editorRef = useRef<MDXEditorMethods | null>(null)
  const lastEmittedRef = useRef(value)
  const caretScrollRafRef = useRef<number | null>(null)
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null)
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null)
  const hasMoreBelow = useHasMoreBelow(scrollEl, value)

  const scheduleCaretScroll = useCallback(() => {
    if (!scrollEl || !containerEl) return
    if (caretScrollRafRef.current !== null) {
      window.cancelAnimationFrame(caretScrollRafRef.current)
    }
    caretScrollRafRef.current = window.requestAnimationFrame(() => {
      caretScrollRafRef.current = null
      scrollCaretIntoView(scrollEl, containerEl)
    })
  }, [scrollEl, containerEl])

  useEffect(() => {
    if (!containerEl) {
      const rafId = window.requestAnimationFrame(() => setScrollEl(null))
      return () => window.cancelAnimationFrame(rafId)
    }
    const syncScrollEl = () => {
      const el = containerEl.querySelector<HTMLElement>('.mdxeditor-root-contenteditable')
      setScrollEl(el)
    }
    const rafId = window.requestAnimationFrame(syncScrollEl)
    const observer = new MutationObserver(syncScrollEl)
    observer.observe(containerEl, { childList: true, subtree: true })
    return () => {
      window.cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [containerEl])

  useEffect(() => {
    if (!scrollEl || !containerEl) return

    const isFocusedInside = () => {
      const active = document.activeElement
      return active instanceof Node && scrollEl.contains(active)
    }

    const handleInput = () => {
      scheduleCaretScroll()
    }

    const handleFocusIn = () => {
      scheduleCaretScroll()
    }

    const handleSelectionChange = () => {
      const selection = window.getSelection()
      if (!selection || !selection.isCollapsed || !selection.focusNode) return
      if (!scrollEl.contains(selection.focusNode)) return
      scheduleCaretScroll()
    }

    const handleViewportResize = () => {
      if (isFocusedInside()) {
        scheduleCaretScroll()
      }
    }

    scrollEl.addEventListener('input', handleInput)
    scrollEl.addEventListener('focusin', handleFocusIn)
    document.addEventListener('selectionchange', handleSelectionChange)
    window.visualViewport?.addEventListener('resize', handleViewportResize)

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (isFocusedInside()) {
          scheduleCaretScroll()
        }
      })
      resizeObserver.observe(scrollEl)
    }

    return () => {
      if (caretScrollRafRef.current !== null) {
        window.cancelAnimationFrame(caretScrollRafRef.current)
        caretScrollRafRef.current = null
      }
      scrollEl.removeEventListener('input', handleInput)
      scrollEl.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('selectionchange', handleSelectionChange)
      window.visualViewport?.removeEventListener('resize', handleViewportResize)
      resizeObserver?.disconnect()
    }
  }, [scrollEl, containerEl, scheduleCaretScroll])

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
      ...(variant === 'rich' ? [quotePlugin(), quoteBreakoutPlugin()] : []),
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3] }),
      listsPlugin(),
      markdownShortcutPlugin(),
      toolbarPlugin({
        toolbarPosition: 'bottom',
        toolbarClassName: 'devo-mdx-toolbar',
        toolbarContents: () => <EditorToolbar allowQuote={variant === 'rich'} />,
      }),
    ],
    [variant],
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
      ref={setContainerEl}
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
          scheduleCaretScroll()
        }}
        plugins={plugins}
        placeholder={placeholder}
        autoFocus={autoFocus ? { defaultSelection: 'rootEnd' } : false}
        className="flex min-h-0 flex-1 flex-col"
        contentEditableClassName="prayer-markdown font-reading reading-size leading-relaxed text-foreground focus:outline-none"
      />
      <ScrollOverflowIndicator visible={hasMoreBelow} fadeClassName={overflowFadeClassName} />
    </div>
  )
}
