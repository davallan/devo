import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

interface MarkdownContentProps {
  children: string
  disableLinks?: boolean
  className?: string
}

export function MarkdownContent({
  children,
  disableLinks = false,
  className,
}: MarkdownContentProps) {
  return (
    <div className={cn('prayer-markdown font-reading reading-size leading-relaxed text-foreground', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={
          disableLinks
            ? {
                a: ({ children: linkChildren }) => <span className="underline">{linkChildren}</span>,
              }
            : {
                a: ({ href, children: linkChildren }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {linkChildren}
                  </a>
                ),
              }
        }
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
