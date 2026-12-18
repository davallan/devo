import { lazy, Suspense } from 'react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import type { MarkdownEditorProps } from '@/components/shared/RichMarkdownEditor'
import { cn } from '@/lib/utils'

export type { MarkdownEditorProps }

const RichMarkdownEditor = lazy(() =>
  import('@/components/shared/RichMarkdownEditor').then((mod) => ({
    default: mod.MarkdownEditor,
  })),
)

/**
 * Lazy-loading wrapper around the MDXEditor implementation so heavy Lexical/CodeMirror
 * chunks are only fetched when a markdown editor is actually rendered.
 */
export function MarkdownEditor(props: MarkdownEditorProps) {
  return (
    <Suspense
      fallback={
        <div
          className={cn(
            'flex items-center justify-center rounded-lg border border-input bg-background',
            props.fillHeight ? 'min-h-0 flex-1' : 'min-h-[160px]',
            props.className,
          )}
        >
          <LoadingSpinner label="Loading editor…" className="py-6" />
        </div>
      }
    >
      <RichMarkdownEditor {...props} />
    </Suspense>
  )
}
