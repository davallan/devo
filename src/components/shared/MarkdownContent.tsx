import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

interface MarkdownContentProps {
  children: string
  compact?: boolean
  disableLinks?: boolean
  className?: string
}

export function MarkdownContent({
  children,
  compact = false,
  disableLinks = false,
  className,
}: MarkdownContentProps) {
  return (
    <div className={cn('prayer-markdown', compact && 'prayer-markdown-compact', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={
          disableLinks
            ? {
                a: ({ children: linkChildren }) => <span className="underline">{linkChildren}</span>,
              }
            : undefined
        }
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
