import '@mdxeditor/editor/style.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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
  cancelLinkEdit$,
  convertSelectionToNode$,
  createRootEditorSubscription$,
  currentBlockType$,
  currentFormat$,
  currentListType$,
  headingsPlugin,
  insertThematicBreak$,
  IS_BOLD,
  IS_ITALIC,
  linkDialogPlugin,
  linkDialogState$,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  MDXEditor,
  type MDXEditorMethods,
  openLinkEditDialog$,
  quotePlugin,
  realmPlugin,
  removeLink$,
  switchFromPreviewToLinkEdit$,
  thematicBreakPlugin,
  toolbarPlugin,
  updateLink$,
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
  $isNodeSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  HISTORY_MERGE_TAG,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  KEY_DOWN_COMMAND,
  KEY_ENTER_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  REDO_COMMAND,
  UNDO_COMMAND,
  type LexicalNode,
} from 'lexical'
import {
  Bold,
  Check,
  ChevronDown,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  Minus,
  Pencil,
  Pilcrow,
  Quote,
  Redo2,
  Undo2,
  Unlink,
  X,
} from 'lucide-react'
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

function isHorizontalRuleNode(node: LexicalNode | null | undefined): node is LexicalNode {
  return node != null && node.getType() === 'horizontalrule'
}

function isAtStartOfTopLevel(
  anchorNode: LexicalNode,
  offset: number,
  topLevel: LexicalNode,
): boolean {
  if (offset !== 0) return false
  let current: LexicalNode | null = anchorNode
  while (current && current !== topLevel) {
    if (current.getPreviousSibling() !== null) return false
    current = current.getParent()
  }
  return current === topLevel
}

function isAtEndOfTopLevel(
  anchorNode: LexicalNode,
  offset: number,
  topLevel: LexicalNode,
): boolean {
  if ($isTextNode(anchorNode)) {
    if (offset < anchorNode.getTextContentSize()) return false
  } else if ($isElementNode(anchorNode)) {
    if (offset < anchorNode.getChildrenSize()) return false
  }
  let current: LexicalNode | null = anchorNode
  while (current && current !== topLevel) {
    if (current.getNextSibling() !== null) return false
    current = current.getParent()
  }
  return current === topLevel
}

function $removeHorizontalRuleAndRestoreCaret(hrNode: LexicalNode): void {
  const prev = hrNode.getPreviousSibling()
  const next = hrNode.getNextSibling()
  hrNode.remove()

  if ($isElementNode(prev)) {
    prev.selectEnd()
    return
  }
  if ($isElementNode(next)) {
    next.selectStart()
    return
  }
  const root = $getRoot()
  if (root.getChildrenSize() === 0) {
    const paragraph = $createParagraphNode()
    root.append(paragraph)
    paragraph.select()
  }
}

const horizontalRuleBehaviorPlugin = realmPlugin({
  init(realm) {
    realm.pub(createRootEditorSubscription$, (editor) => {
      const unregisterBackspace = editor.registerCommand(
        KEY_BACKSPACE_COMMAND,
        (event) => {
          const selection = $getSelection()

          // If a horizontal rule is selected as a NodeSelection, delete it and keep a RangeSelection.
          if ($isNodeSelection(selection)) {
            const selectedNodes = selection.getNodes()
            if (selectedNodes.length === 1 && isHorizontalRuleNode(selectedNodes[0])) {
              event?.preventDefault()
              $removeHorizontalRuleAndRestoreCaret(selectedNodes[0])
              return true
            }
            return false
          }

          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return false
          }

          const anchorNode = selection.anchor.getNode()
          const topLevel = anchorNode.getTopLevelElement()
          if (!topLevel || !$isParagraphNode(topLevel)) return false

          if (!isAtStartOfTopLevel(anchorNode, selection.anchor.offset, topLevel)) {
            return false
          }

          const prevSibling = topLevel.getPreviousSibling()
          if (!isHorizontalRuleNode(prevSibling)) return false

          // Delete the preceding horizontal rule directly instead of letting Lexical switch to a
          // NodeSelection (which drops the text caret and closes the mobile virtual keyboard).
          event?.preventDefault()
          const beforeHr = prevSibling.getPreviousSibling()
          prevSibling.remove()

          if (topLevel.getTextContent().trim() === '' && $isElementNode(beforeHr)) {
            topLevel.remove()
            beforeHr.selectEnd()
          }
          return true
        },
        COMMAND_PRIORITY_HIGH,
      )

      const unregisterDelete = editor.registerCommand(
        KEY_DELETE_COMMAND,
        (event) => {
          const selection = $getSelection()

          if ($isNodeSelection(selection)) {
            const selectedNodes = selection.getNodes()
            if (selectedNodes.length === 1 && isHorizontalRuleNode(selectedNodes[0])) {
              event?.preventDefault()
              $removeHorizontalRuleAndRestoreCaret(selectedNodes[0])
              return true
            }
            return false
          }

          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return false
          }

          const anchorNode = selection.anchor.getNode()
          const topLevel = anchorNode.getTopLevelElement()
          if (!topLevel) return false

          if (!isAtEndOfTopLevel(anchorNode, selection.anchor.offset, topLevel)) {
            return false
          }

          const nextSibling = topLevel.getNextSibling()
          if (!isHorizontalRuleNode(nextSibling)) return false

          event?.preventDefault()
          nextSibling.remove()
          return true
        },
        COMMAND_PRIORITY_HIGH,
      )

      const unregisterEnter = editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          const selection = $getSelection()
          if (!$isNodeSelection(selection)) return false
          const selectedNodes = selection.getNodes()
          if (selectedNodes.length !== 1 || !isHorizontalRuleNode(selectedNodes[0])) {
            return false
          }
          event?.preventDefault()
          const paragraph = $createParagraphNode()
          selectedNodes[0].insertAfter(paragraph)
          paragraph.select()
          return true
        },
        COMMAND_PRIORITY_HIGH,
      )

      // When a new horizontal rule is inserted (via toolbar button or `---` markdown shortcut),
      // ensure the line immediately after it is a normal paragraph rather than a leftover heading/quote.
      const unregisterUpdate = editor.registerUpdateListener(
        ({ editorState, prevEditorState, tags }) => {
          if (prevEditorState.isEmpty() || tags.has('historic')) return
          const rootEl = editor.getRootElement()
          if (!rootEl || !rootEl.contains(document.activeElement)) return

          const prevHrKeys = new Set<string>()
        prevEditorState.read(() => {
          for (const child of $getRoot().getChildren()) {
            if (isHorizontalRuleNode(child)) {
              prevHrKeys.add(child.getKey())
            }
          }
        })

        const newHrKeys: string[] = []
        editorState.read(() => {
          for (const child of $getRoot().getChildren()) {
            if (isHorizontalRuleNode(child) && !prevHrKeys.has(child.getKey())) {
              newHrKeys.push(child.getKey())
            }
          }
        })

        if (newHrKeys.length === 0) return

        editor.update(
          () => {
            const root = $getRoot()
            const newHrKeySet = new Set(newHrKeys)
            for (const child of root.getChildren()) {
              if (!isHorizontalRuleNode(child) || !newHrKeySet.has(child.getKey())) continue

              const prev = child.getPreviousSibling()
              if (
                prev &&
                ($isHeadingNode(prev) || $isQuoteNode(prev)) &&
                prev.getTextContent().trim() === ''
              ) {
                prev.remove()
              }

              const next = child.getNextSibling()
              if (!next) {
                const paragraph = $createParagraphNode()
                child.insertAfter(paragraph)
                paragraph.select()
              } else if (
                ($isHeadingNode(next) ||
                  $isQuoteNode(next) ||
                  next.getType() === 'list') &&
                next.getTextContent().trim() === ''
              ) {
                const paragraph = $createParagraphNode()
                next.replace(paragraph)
                paragraph.select()
              } else if ($isNodeSelection($getSelection()) && $isElementNode(next)) {
                next.selectStart()
              }
            }
          },
          { tag: HISTORY_MERGE_TAG },
        )
      })

      return () => {
        unregisterBackspace()
        unregisterDelete()
        unregisterEnter()
        unregisterUpdate()
      }
    })
  },
})

const disableLinkShortcutPlugin = realmPlugin({
  init(realm) {
    realm.pub(createRootEditorSubscription$, (editor) =>
      editor.registerCommand(
        KEY_DOWN_COMMAND,
        (event) => {
          if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
            // Stop MDXEditor's linkDialogPlugin (COMMAND_PRIORITY_HIGH) from opening the link bar
            // while letting the DOM event bubble up to AppShell's Cmd/Ctrl+K command palette handler.
            return true
          }
          return false
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    )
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
  { level: 'h1', label: 'Heading 1', icon: Heading1, textClassName: 'font-serif text-sm font-semibold' },
  { level: 'h2', label: 'Heading 2', icon: Heading2, textClassName: 'font-serif text-[13px] font-semibold' },
  { level: 'h3', label: 'Heading 3', icon: Heading3, textClassName: 'font-serif text-xs font-semibold' },
] as const

function HeadingDropdown({
  currentBlockType,
  onSelect,
}: {
  currentBlockType: string | undefined
  onSelect: (level: 'paragraph' | 'h1' | 'h2' | 'h3') => void
}) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ left: number; bottom: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const activeHeading = HEADING_OPTIONS.find((option) => option.level === currentBlockType)
  const TriggerIcon = activeHeading?.icon ?? Pilcrow

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const menuWidth = 160
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - menuWidth - 8))
    const bottom = Math.max(8, window.innerHeight - rect.top + 6)
    setPosition({ left, bottom })
  }, [])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }

    const handleViewportChange = () => {
      setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
    }
  }, [open])

  const handleToggle = () => {
    hapticTap()
    if (open) {
      setOpen(false)
      return
    }
    updatePosition()
    setOpen(true)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={activeHeading ? activeHeading.label : 'Text style'}
        aria-label={activeHeading ? activeHeading.label : 'Text style'}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => {
          e.preventDefault()
        }}
        onClick={handleToggle}
        className={cn(
          'inline-flex h-8 shrink-0 items-center justify-center gap-0.5 rounded-md px-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:px-1.5',
          activeHeading || open
            ? 'bg-background text-primary shadow-xs'
            : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <TriggerIcon className="h-3.5 w-3.5" />
        <ChevronDown className={cn('h-3 w-3 opacity-70 transition-transform', open && 'rotate-180')} />
      </button>

      {open &&
        position &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Text style"
            style={{ left: position.left, bottom: position.bottom }}
            className="fixed z-50 w-40 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!activeHeading}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                hapticTap()
                onSelect('paragraph')
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer',
                !activeHeading
                  ? 'bg-muted text-primary font-medium'
                  : 'text-foreground hover:bg-muted/70',
              )}
            >
              <Pilcrow className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="flex-1">Normal text</span>
              {!activeHeading && <Check className="h-3.5 w-3.5 shrink-0" />}
            </button>

            {HEADING_OPTIONS.map(({ level, label, icon: Icon, textClassName }) => {
              const selected = currentBlockType === level
              return (
                <button
                  key={level}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    hapticTap()
                    onSelect(selected ? 'paragraph' : level)
                    setOpen(false)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer',
                    selected
                      ? 'bg-muted text-primary'
                      : 'text-foreground hover:bg-muted/70',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className={cn('flex-1 leading-tight', textClassName)}>{label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}

interface ToolbarIconButtonProps {
  active?: boolean
  disabled?: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}

function ToolbarIconButton({
  active = false,
  disabled = false,
  label,
  onClick,
  children,
}: ToolbarIconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onMouseDown={(e) => {
        // Keep focus in the editor and keep the mobile keyboard open when tapping formatting icons.
        e.preventDefault()
      }}
      onClick={() => {
        if (disabled) return
        hapticTap()
        onClick()
      }}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 sm:h-7 sm:w-7',
        active
          ? 'bg-background text-primary shadow-xs'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function normalizeLinkUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(trimmed)) {
    return trimmed
  }
  return `https://${trimmed}`
}

function EmptyLinkDialog() {
  return <></>
}

function InlineLinkEditBar({
  initialUrl,
  initialText,
  initialTitle,
  showAnchorText,
  canRemove,
  onSave,
  onRemove,
  onCancel,
}: {
  initialUrl: string
  initialText: string
  initialTitle: string
  showAnchorText: boolean
  canRemove: boolean
  onSave: (payload: { url: string; text: string; title: string }) => void
  onRemove: () => void
  onCancel: () => void
}) {
  const [url, setUrl] = useState(initialUrl)
  const [text, setText] = useState(initialText)
  const urlInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    urlInputRef.current?.focus()
    urlInputRef.current?.select()
  }, [])

  const handleSave = () => {
    const normalized = normalizeLinkUrl(url)
    if (!normalized) {
      if (canRemove) {
        onRemove()
      } else {
        onCancel()
      }
      return
    }
    onSave({ url: normalized, text: text.trim(), title: initialTitle })
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      handleSave()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    }
  }

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 border-b border-border/65 px-2 py-1.5"
      onKeyDown={handleKeyDown}
    >
      <input
        ref={urlInputRef}
        type="url"
        inputMode="url"
        enterKeyHint={showAnchorText ? 'next' : 'done'}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://example.com"
        aria-label="Link URL"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        data-1p-ignore="true"
        data-lpignore="true"
        data-bwignore="true"
        data-form-type="other"
        className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-ring/60 focus:outline-none sm:h-7 sm:px-2 sm:text-xs"
      />
      {showAnchorText && (
        <input
          type="text"
          inputMode="text"
          enterKeyHint="done"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Link text"
          aria-label="Link text"
          autoComplete="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          data-form-type="other"
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-ring/60 focus:outline-none sm:h-7 sm:max-w-[180px] sm:px-2 sm:text-xs"
        />
      )}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title="Save link"
          aria-label="Save link"
          onClick={() => {
            hapticTap()
            handleSave()
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        {canRemove && (
          <button
            type="button"
            title="Remove link"
            aria-label="Remove link"
            onClick={() => {
              hapticTap()
              onRemove()
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          title="Cancel"
          aria-label="Cancel link edit"
          onClick={() => {
            hapticTap()
            onCancel()
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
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
  const insertThematicBreak = usePublisher(insertThematicBreak$)
  const linkDialogState = useCellValue(linkDialogState$)
  const openLinkEditDialog = usePublisher(openLinkEditDialog$)
  const updateLink = usePublisher(updateLink$)
  const cancelLinkEdit = usePublisher(cancelLinkEdit$)
  const switchFromPreviewToLinkEdit = usePublisher(switchFromPreviewToLinkEdit$)
  const removeLink = usePublisher(removeLink$)

  const [historyCanUndo, setHistoryCanUndo] = useState(false)
  const [historyCanRedo, setHistoryCanRedo] = useState(false)

  useEffect(() => {
    if (!activeEditor) return
    const unregisterUndo = activeEditor.registerCommand(
      CAN_UNDO_COMMAND,
      (payload) => {
        setHistoryCanUndo(payload)
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )
    const unregisterRedo = activeEditor.registerCommand(
      CAN_REDO_COMMAND,
      (payload) => {
        setHistoryCanRedo(payload)
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )
    return () => {
      unregisterUndo()
      unregisterRedo()
    }
  }, [activeEditor])

  const canUndo = Boolean(activeEditor) && historyCanUndo
  const canRedo = Boolean(activeEditor) && historyCanRedo

  const isBullet = currentListType === 'bullet'
  const isQuote = currentBlockType === 'quote'
  const isLinkActive = linkDialogState.type !== 'inactive'

  const handleInsertDivider = () => {
    if (!activeEditor) return
    activeEditor.focus(() => {
      activeEditor.update(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) return

        const anchorNode = selection.anchor.getNode()
        const topLevel = anchorNode.getTopLevelElement()
        if (!topLevel) return

        if ($isHeadingNode(topLevel) || $isQuoteNode(topLevel)) {
          if (topLevel.getTextContent().trim() === '') {
            const paragraph = $createParagraphNode()
            topLevel.replace(paragraph)
            paragraph.select()
          } else if (
            selection.isCollapsed() &&
            isAtEndOfTopLevel(anchorNode, selection.anchor.offset, topLevel)
          ) {
            const paragraph = $createParagraphNode()
            topLevel.insertAfter(paragraph)
            paragraph.select()
          } else if (
            selection.isCollapsed() &&
            isAtStartOfTopLevel(anchorNode, selection.anchor.offset, topLevel)
          ) {
            const paragraph = $createParagraphNode()
            topLevel.insertBefore(paragraph)
            paragraph.select()
          }
        }
      })
      insertThematicBreak()
    })
  }

  const handleOpenLink = () => {
    if (linkDialogState.type === 'preview') {
      switchFromPreviewToLinkEdit()
      return
    }
    if (linkDialogState.type === 'edit') {
      cancelLinkEdit()
      return
    }
    if (!activeEditor) return
    const hasSelection = activeEditor.getEditorState().read(() => $isRangeSelection($getSelection()))
    if (hasSelection) {
      openLinkEditDialog()
    } else {
      activeEditor.focus(() => {
        openLinkEditDialog()
      })
    }
  }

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
    <div className="flex w-full flex-col">
      {linkDialogState.type === 'preview' && (
        <div className="flex items-center gap-1.5 border-b border-border/65 px-2 py-1.5 text-xs">
          <a
            href={linkDialogState.href ?? linkDialogState.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 flex-1 items-center gap-1 text-primary underline underline-offset-2"
            title={linkDialogState.url}
          >
            <span className="truncate">{linkDialogState.url}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
          <button
            type="button"
            title="Edit link"
            aria-label="Edit link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              hapticTap()
              switchFromPreviewToLinkEdit()
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Remove link"
            aria-label="Remove link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              hapticTap()
              removeLink()
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Close link preview"
            aria-label="Close link preview"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              hapticTap()
              cancelLinkEdit()
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:h-7 sm:w-7"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {linkDialogState.type === 'edit' && (
        <InlineLinkEditBar
          key={`${linkDialogState.linkNodeKey}:${linkDialogState.initialUrl}:${linkDialogState.text}`}
          initialUrl={linkDialogState.url}
          initialText={linkDialogState.text}
          initialTitle={linkDialogState.title}
          showAnchorText={linkDialogState.withAnchorText}
          canRemove={linkDialogState.initialUrl.length > 0}
          onSave={updateLink}
          onRemove={removeLink}
          onCancel={cancelLinkEdit}
        />
      )}

      <div className="relative w-full">
        <div
          role="toolbar"
          aria-label="Formatting options"
          data-toolbar-scroll="true"
          className="flex w-full items-center gap-0.5 overflow-x-auto px-1.5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
        <HeadingDropdown
          currentBlockType={currentBlockType}
          onSelect={(level) =>
            convertSelectionToNode(() =>
              level === 'paragraph' ? $createParagraphNode() : $createHeadingNode(level),
            )
          }
        />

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
        <ToolbarIconButton
          active={isLinkActive}
          label="Link"
          onClick={handleOpenLink}
        >
          <Link2 className="h-3.5 w-3.5" />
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

        <ToolbarIconButton
          label="Horizontal divider"
          onClick={handleInsertDivider}
        >
          <Minus className="h-3.5 w-3.5" />
        </ToolbarIconButton>

        <div className="ml-auto flex shrink-0 items-center gap-0.5 pl-1">
          <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          <ToolbarIconButton
            disabled={!canUndo}
            label="Undo"
            onClick={() => activeEditor?.dispatchCommand(UNDO_COMMAND, undefined)}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </ToolbarIconButton>
          <ToolbarIconButton
            disabled={!canRedo}
            label="Redo"
            onClick={() => activeEditor?.dispatchCommand(REDO_COMMAND, undefined)}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </ToolbarIconButton>
        </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-linear-to-l from-muted/85 to-transparent sm:hidden"
        />
      </div>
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
      thematicBreakPlugin(),
      horizontalRuleBehaviorPlugin(),
      linkPlugin(),
      linkDialogPlugin({
        LinkDialog: EmptyLinkDialog,
        showLinkTitleField: false,
      }),
      disableLinkShortcutPlugin(),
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
      <ScrollOverflowIndicator
        visible={hasMoreBelow}
        fadeClassName={overflowFadeClassName}
        className="bottom-[37px]"
      />
    </div>
  )
}
