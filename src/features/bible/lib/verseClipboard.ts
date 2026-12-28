import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'

export interface ParsedQuoteBlock {
  paragraphs: string[]
  attribution?: string
}

const DEVO_QUOTE_ATTR = 'data-devo-quote'
const BLOCKQUOTE_STYLE =
  'margin:0 0 12px 0;padding:4px 0 4px 12px;border-left:3px solid #7C5338;'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Markdown blockquote format saved into reflections, prayers, and margin notes. */
export function formatSelectionMarkdownQuote(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    return `${selectedVerse.groups.map((g) => `> ${g.text}`).join('\n>\n')}\n> — **${selectedVerse.reference}**`
  }
  return selectedVerse.groups
    .map((g) => `> ${g.text}\n> — **${g.reference} (BSB)**`)
    .join('\n\n')
}

/** Clean human-readable plain-text format for text messages, shares, and plain-text targets. */
export function formatSelectionPlainTextQuote(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    const body = selectedVerse.groups.map((g) => g.text).join('\n\n')
    return `“${body}”\n— ${selectedVerse.reference}`
  }
  return selectedVerse.groups
    .map((g) => `“${g.text}”\n— ${g.reference} (BSB)`)
    .join('\n\n')
}

/** Rich HTML blockquote format for email bodies, rich notes, and in-app pasting. */
export function formatSelectionHtmlQuote(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    const paragraphs = selectedVerse.groups
      .map((g) => `<p style="margin:0 0 8px 0;">${escapeHtml(g.text)}</p>`)
      .join('')
    return `<blockquote ${DEVO_QUOTE_ATTR}="true" style="${BLOCKQUOTE_STYLE}">${paragraphs}<p style="margin:0;">— <strong>${escapeHtml(selectedVerse.reference)}</strong></p></blockquote>`
  }
  return selectedVerse.groups
    .map(
      (g) =>
        `<blockquote ${DEVO_QUOTE_ATTR}="true" style="${BLOCKQUOTE_STYLE}"><p style="margin:0;">${escapeHtml(g.text)}<br />— <strong>${escapeHtml(g.reference)} (BSB)</strong></p></blockquote>`,
    )
    .join('')
}

function tryRichExecCommandCopy(plainText: string, html: string): boolean {
  if (typeof document === 'undefined') return false
  let intercepted = false
  const handleCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', plainText)
    e.clipboardData.setData('text/html', html)
    intercepted = true
  }

  document.addEventListener('copy', handleCopy)
  const textarea = document.createElement('textarea')
  textarea.value = plainText
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  textarea.style.pointerEvents = 'none'
  document.body.appendChild(textarea)
  textarea.select()

  let ok = false
  try {
    ok = document.execCommand('copy')
  } finally {
    document.removeEventListener('copy', handleCopy)
    document.body.removeChild(textarea)
  }

  return ok && intercepted
}

/**
 * Copies both rich HTML and clean plain-text representations to the system clipboard,
 * falling back cleanly across browser clipboard permission models.
 */
export async function copyVerseQuoteToClipboard(
  plainText: string,
  html: string,
): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      return
    } catch {
      // Fall back to rich execCommand copy when ClipboardItem write is blocked or unsupported
    }
  }

  if (tryRichExecCommandCopy(plainText, html)) {
    return
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plainText)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = plainText
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)
  if (!ok) {
    throw new Error('Copy command failed')
  }
}

function stripAttributionPrefix(line: string): string | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('—')) return null
  const rest = trimmed.slice(1).trim()
  if (!rest) return null
  return rest.replace(/^\*\*(.+)\*\*$/, '$1').trim()
}

/** Parses `data-devo-quote="true"` HTML blockquotes produced by `formatSelectionHtmlQuote`. */
export function parseDevoHtmlQuotes(html: string): ParsedQuoteBlock[] | null {
  if (!html || !html.includes(DEVO_QUOTE_ATTR) || typeof DOMParser === 'undefined') {
    return null
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const quoteEls = Array.from(doc.querySelectorAll(`blockquote[${DEVO_QUOTE_ATTR}]`))
  if (quoteEls.length === 0) return null

  const blocks: ParsedQuoteBlock[] = []
  for (const bq of quoteEls) {
    const pEls = Array.from(bq.querySelectorAll('p'))
    const rawLines: string[] = []
    if (pEls.length > 0) {
      for (const p of pEls) {
        const clone = p.cloneNode(true) as HTMLElement
        for (const br of Array.from(clone.querySelectorAll('br'))) {
          br.replaceWith('\n')
        }
        const text = (clone.textContent ?? '').trim()
        if (!text) continue
        for (const subline of text.split(/\r?\n/)) {
          const cleaned = subline.trim()
          if (cleaned) rawLines.push(cleaned)
        }
      }
    } else {
      const text = (bq.textContent ?? '').trim()
      if (text) rawLines.push(text)
    }

    if (rawLines.length === 0) continue

    let attribution: string | undefined
    const lastLine = rawLines[rawLines.length - 1]
    const parsedAttr = lastLine ? stripAttributionPrefix(lastLine) : null
    if (parsedAttr && rawLines.length > 1) {
      attribution = parsedAttr
      rawLines.pop()
    }

    blocks.push({ paragraphs: rawLines, attribution })
  }

  return blocks.length > 0 ? blocks : null
}

/**
 * Parses clean plain-text Devo quotes (`“...”\n— Reference`) when an OS or mobile
 * keyboard strips `text/html` during paste.
 */
export function parsePlainTextQuotes(plain: string): ParsedQuoteBlock[] | null {
  const trimmed = plain.trim()
  if (!trimmed || !trimmed.startsWith('“')) return null

  // Split into quote blocks that end with a `— Reference` line.
  const lines = trimmed.split(/\r?\n/)
  const blocks: ParsedQuoteBlock[] = []
  let currentLines: string[] = []

  for (const line of lines) {
    const t = line.trim()
    const attr = stripAttributionPrefix(t)
    if (attr && currentLines.length > 0) {
      const joined = currentLines.join('\n').trim()
      if (!joined.startsWith('“') || !joined.endsWith('”')) {
        return null
      }
      const inner = joined.slice(1, -1).trim()
      if (!inner) return null
      const paragraphs = inner
        .split(/\n{2,}/)
        .map((p) => p.replace(/\n+/g, ' ').trim())
        .filter(Boolean)
      if (paragraphs.length === 0) return null
      blocks.push({ paragraphs, attribution: attr })
      currentLines = []
    } else if (t || currentLines.length > 0) {
      currentLines.push(t)
    }
  }

  // Reject if leftover non-empty lines remain without an attribution.
  if (currentLines.some((l) => l.trim().length > 0)) return null
  return blocks.length > 0 ? blocks : null
}

/** Parses Markdown blockquotes (`> ...`) into structured quote blocks. */
export function parseMarkdownQuotes(plain: string): ParsedQuoteBlock[] | null {
  const trimmed = plain.trim()
  if (!trimmed) return null

  const rawGroups = trimmed.split(/\r?\n[ \t]*\r?\n/)
  const blocks: ParsedQuoteBlock[] = []

  for (const group of rawGroups) {
    const lines = group.split(/\r?\n/)
    const paragraphs: string[] = []
    let currentParagraphLines: string[] = []

    for (const line of lines) {
      const t = line.trim()
      if (!t) continue
      if (!t.startsWith('>')) return null
      const content = t.slice(1).trim()
      if (!content) {
        if (currentParagraphLines.length > 0) {
          paragraphs.push(currentParagraphLines.join('\n'))
          currentParagraphLines = []
        }
      } else {
        currentParagraphLines.push(content)
      }
    }
    if (currentParagraphLines.length > 0) {
      paragraphs.push(currentParagraphLines.join('\n'))
    }
    if (paragraphs.length === 0) continue

    // Check whether the final line of the last paragraph is an attribution (`— **Ref**` or `— Ref`).
    let attribution: string | undefined
    const lastPara = paragraphs[paragraphs.length - 1]!
    const lastParaLines = lastPara.split('\n')
    const maybeAttr = stripAttributionPrefix(lastParaLines[lastParaLines.length - 1]!)
    if (maybeAttr && (paragraphs.length > 1 || lastParaLines.length > 1)) {
      attribution = maybeAttr
      if (lastParaLines.length === 1) {
        paragraphs.pop()
      } else {
        paragraphs[paragraphs.length - 1] = lastParaLines.slice(0, -1).join('\n')
      }
    }

    if (paragraphs.length > 0) {
      blocks.push({ paragraphs, attribution })
    }
  }

  return blocks.length > 0 ? blocks : null
}

/** Extracts structured quote blocks from a pasted clipboard payload (HTML, clean quote text, or Markdown). */
export function parsePastedVerseQuotes(
  html: string,
  plain: string,
): ParsedQuoteBlock[] | null {
  return (
    parseDevoHtmlQuotes(html) ??
    parsePlainTextQuotes(plain) ??
    parseMarkdownQuotes(plain)
  )
}
