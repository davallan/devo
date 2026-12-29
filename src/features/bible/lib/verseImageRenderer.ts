import {
  resolveVerseImagePalette,
  VERSE_IMAGE_ASPECT_RATIOS,
  VERSE_IMAGE_FONT_SPECS,
  type VerseImageConfig,
  type VerseImagePalette,
} from '@/features/bible/lib/verseImageConfig'

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return hex
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function drawFallbackBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: VerseImagePalette,
  frameSeed: number,
): void {
  const [c0, c1, c2, c3] = palette.meshColors
  ctx.fillStyle = c0
  ctx.fillRect(0, 0, width, height)

  const angle = ((frameSeed % 36) / 36) * Math.PI * 2
  const shiftX = Math.cos(angle) * width * 0.12
  const shiftY = Math.sin(angle) * height * 0.1

  const grad1 = ctx.createRadialGradient(
    width * 0.22 + shiftX,
    height * 0.2 + shiftY,
    0,
    width * 0.22 + shiftX,
    height * 0.2 + shiftY,
    Math.max(width, height) * 0.85,
  )
  grad1.addColorStop(0, hexToRgba(c3, palette.isDark ? 0.65 : 0.78))
  grad1.addColorStop(0.55, hexToRgba(c2, palette.isDark ? 0.35 : 0.48))
  grad1.addColorStop(1, hexToRgba(c0, 0))
  ctx.fillStyle = grad1
  ctx.fillRect(0, 0, width, height)

  const grad2 = ctx.createRadialGradient(
    width * 0.8 - shiftX,
    height * 0.82 - shiftY,
    0,
    width * 0.8 - shiftX,
    height * 0.82 - shiftY,
    Math.max(width, height) * 0.78,
  )
  grad2.addColorStop(0, hexToRgba(c2, palette.isDark ? 0.55 : 0.68))
  grad2.addColorStop(0.6, hexToRgba(c1, palette.isDark ? 0.25 : 0.4))
  grad2.addColorStop(1, hexToRgba(c0, 0))
  ctx.fillStyle = grad2
  ctx.fillRect(0, 0, width, height)
}

function drawShaderBackdropCover(
  ctx: CanvasRenderingContext2D,
  shaderCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  palette: VerseImagePalette,
): boolean {
  const sw = shaderCanvas.width
  const sh = shaderCanvas.height
  if (sw <= 0 || sh <= 0) return false

  try {
    const scale = Math.max(width / sw, height / sh)
    const drawW = sw * scale
    const drawH = sh * scale
    const dx = (width - drawW) / 2
    const dy = (height - drawH) / 2

    ctx.save()
    ctx.globalAlpha = palette.isDark ? 0.84 : 0.88
    ctx.drawImage(shaderCanvas, dx, dy, drawW, drawH)
    ctx.restore()
    return true
  } catch {
    return false
  }
}

function wrapTextParagraphs(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean)

  if (paragraphs.length === 0) return []

  const lines: string[] = []

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    if (pIdx > 0) {
      lines.push('')
    }
    const words = paragraphs[pIdx].split(/\s+/)
    let currentLine = ''

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate
        continue
      }

      if (currentLine) {
        lines.push(currentLine)
        currentLine = ''
      }

      // Break unusually long tokens cleanly if they exceed a single line
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = ''
        for (const ch of word) {
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk)
            chunk = ch
          } else {
            chunk += ch
          }
        }
        currentLine = chunk
      } else {
        currentLine = word
      }
    }

    if (currentLine) {
      lines.push(currentLine)
    }
  }

  return lines
}

function measureLayout(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontStack: string,
  maxWidth: number,
  maxHeight: number,
  maxFontSize: number,
  minFontSize: number,
): { fontSize: number; lineHeight: number; lines: string[]; totalHeight: number } {
  let fontSize = maxFontSize
  let lines: string[] = []
  let lineHeight = fontSize * 1.48

  while (fontSize >= minFontSize) {
    ctx.font = `400 ${fontSize}px ${fontStack}`
    lines = wrapTextParagraphs(ctx, text, maxWidth)
    lineHeight = fontSize * (fontSize >= 56 ? 1.42 : 1.5)
    let height = 0
    for (const line of lines) {
      height += line === '' ? lineHeight * 0.55 : lineHeight
    }
    if (height <= maxHeight || fontSize === minFontSize) {
      return { fontSize, lineHeight, lines, totalHeight: height }
    }
    fontSize = Math.max(minFontSize, fontSize - 2)
  }

  return { fontSize: minFontSize, lineHeight: minFontSize * 1.5, lines, totalHeight: 0 }
}

/** Ensures the selected Devo reading web font is loaded before painting to Canvas 2D. */
export async function ensureVerseImageFontLoaded(
  fontFamily: VerseImageConfig['fontFamily'],
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  const spec = VERSE_IMAGE_FONT_SPECS[fontFamily]
  try {
    if (spec.preloadFamily) {
      await Promise.allSettled([
        document.fonts.load(`400 48px "${spec.preloadFamily}"`),
        document.fonts.load(`600 32px "${spec.preloadFamily}"`),
      ])
    }
    await document.fonts.ready
  } catch {
    // Continue with fallback font metrics if font loading fails offline
  }
}

/**
 * Renders the full-resolution verse image onto a 2D `<canvas>` using Devo's theme colors,
 * an optional captured unanimated WebGL shader canvas, and auto-fitted editorial typography.
 */
export function renderVerseImageToCanvas(
  canvas: HTMLCanvasElement,
  config: VerseImageConfig,
  shaderCanvas?: HTMLCanvasElement | null,
): void {
  const aspect = VERSE_IMAGE_ASPECT_RATIOS[config.aspectRatio]
  const width = aspect.width
  const height = aspect.height
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const palette = resolveVerseImagePalette(config.colorTheme, config.mode)
  const fontSpec = VERSE_IMAGE_FONT_SPECS[config.fontFamily]
  const minDim = Math.min(width, height)

  // 1. Base theme background + unanimated shader (or rich radial gradient fallback)
  ctx.fillStyle = palette.background
  ctx.fillRect(0, 0, width, height)

  const usedShader =
    config.backgroundEffect !== 'solid' &&
    Boolean(shaderCanvas) &&
    drawShaderBackdropCover(ctx, shaderCanvas!, width, height, palette)

  if (config.backgroundEffect !== 'solid' && !usedShader) {
    drawFallbackBackdrop(ctx, width, height, palette, config.frameSeed)
  }

  // 2. Subtle center legibility wash + gentle edge vignette
  const wash = ctx.createRadialGradient(
    width / 2,
    height / 2,
    minDim * 0.08,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72,
  )
  wash.addColorStop(0, hexToRgba(palette.background, palette.isDark ? 0.16 : 0.22))
  wash.addColorStop(1, hexToRgba(palette.background, palette.isDark ? 0.34 : 0.12))
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, width, height)

  // 3. Optional subtle editorial inset frame
  const frameInset = Math.round(minDim * 0.055)
  if (config.framed) {
    ctx.save()
    ctx.strokeStyle = hexToRgba(palette.primary, palette.isDark ? 0.32 : 0.25)
    ctx.lineWidth = 2
    ctx.strokeRect(frameInset, frameInset, width - frameInset * 2, height - frameInset * 2)
    ctx.restore()
  }

  // 4. Typography layout
  const horizontalPad = Math.round(width * (config.aspectRatio === 'landscape' ? 0.12 : 0.115))
  const topPad = Math.round(height * (config.aspectRatio === 'story' ? 0.14 : 0.13))
  const bottomPad = Math.round(height * (config.aspectRatio === 'story' ? 0.12 : 0.11))
  const maxTextWidth = width - horizontalPad * 2

  const refText = config.reference.trim()
  const refFontSize = Math.round(minDim * 0.031)
  const quoteMarkHeight = Math.round(minDim * 0.055)
  const ruleGapTop = Math.round(minDim * 0.044)
  const ruleGapBottom = Math.round(minDim * 0.034)
  const refBlockHeight = refText ? ruleGapTop + 2 + ruleGapBottom + refFontSize : 0
  const footerHeight = config.showAttribution ? Math.round(minDim * 0.055) : 0
  const maxBodyHeight = Math.max(
    minDim * 0.3,
    height - topPad - bottomPad - quoteMarkHeight - refBlockHeight - footerHeight,
  )

  const maxFontSize = Math.round(
    minDim * (config.aspectRatio === 'landscape' ? 0.068 : 0.064),
  )
  const minFontSize = Math.round(minDim * 0.024)

  const cleanText = config.text.trim()
  const layout = measureLayout(
    ctx,
    cleanText || 'Select or type a Scripture passage…',
    fontSpec.stack,
    maxTextWidth,
    maxBodyHeight,
    maxFontSize,
    minFontSize,
  )

  const totalContentHeight = quoteMarkHeight + layout.totalHeight + refBlockHeight
  const availableVerticalSpace = height - topPad - bottomPad - footerHeight
  const startY = topPad + Math.max(0, (availableVerticalSpace - totalContentHeight) / 2)

  const isCentered = config.alignment === 'center'
  const textX = isCentered ? width / 2 : horizontalPad
  ctx.textAlign = isCentered ? 'center' : 'left'
  ctx.textBaseline = 'top'

  // Opening ornamental quote mark
  ctx.save()
  ctx.fillStyle = hexToRgba(palette.primary, palette.isDark ? 0.55 : 0.45)
  const ornamentSize = Math.round(minDim * 0.088)
  ctx.font = `600 ${ornamentSize}px Georgia, serif`
  ctx.fillText('“', textX, startY - ornamentSize * 0.24)
  ctx.restore()

  // Verse text
  ctx.save()
  ctx.fillStyle = palette.foreground
  ctx.font = `400 ${layout.fontSize}px ${fontSpec.stack}`
  let cursorY = startY + quoteMarkHeight
  for (const line of layout.lines) {
    if (line === '') {
      cursorY += layout.lineHeight * 0.55
      continue
    }
    ctx.fillText(line, textX, cursorY)
    cursorY += layout.lineHeight
  }
  ctx.restore()

  // Accent divider rule + reference
  if (refText) {
    const ruleY = cursorY + ruleGapTop * 0.72
    const ruleWidth = Math.round(minDim * 0.06)
    const ruleX = isCentered ? (width - ruleWidth) / 2 : horizontalPad

    ctx.save()
    ctx.fillStyle = hexToRgba(palette.primary, palette.isDark ? 0.72 : 0.6)
    ctx.fillRect(ruleX, ruleY, ruleWidth, 2.5)

    ctx.fillStyle = palette.primary
    ctx.font = `600 ${refFontSize}px ${fontSpec.stack}`
    ctx.fillText(refText, textX, ruleY + ruleGapBottom)
    ctx.restore()
  }

  // Optional subtle footer attribution
  if (config.showAttribution) {
    ctx.save()
    const footerFontSize = Math.round(minDim * 0.02)
    ctx.font = `500 ${footerFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
    ctx.fillStyle = hexToRgba(palette.muted, palette.isDark ? 0.78 : 0.75)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    const footerY = config.framed
      ? height - frameInset - Math.round(minDim * 0.032)
      : height - Math.round(minDim * 0.055)
    ctx.fillText('BEREAN STANDARD BIBLE  ·  DEVO', width / 2, footerY)
    ctx.restore()
  }
}

/** Generates a full-resolution PNG Blob entirely in the browser. */
export async function exportVerseImagePngBlob(
  config: VerseImageConfig,
  shaderCanvas?: HTMLCanvasElement | null,
): Promise<Blob> {
  await ensureVerseImageFontLoaded(config.fontFamily)

  const canvas = document.createElement('canvas')
  renderVerseImageToCanvas(canvas, config, shaderCanvas)

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not generate PNG image.'))
      },
      'image/png',
      1,
    )
  })
}

/** Builds a clean download filename such as `john-3-16-parchment.png`. */
export function buildVerseImageFilename(reference: string, colorTheme: string): string {
  const slug = reference
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const base = slug || 'verse'
  return `${base}-${colorTheme}.png`
}

/** Triggers a browser-only file download for a generated PNG Blob. */
export function downloadVerseImageBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
