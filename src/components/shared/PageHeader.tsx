import type React from 'react'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { hapticTap } from '@/lib/haptics'

interface PageHeaderProps {
  title: string
  subtitle?: string
  onBack?: () => void
  backLabel?: string
  actions?: React.ReactNode
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  actions,
}: PageHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              hapticTap()
              onBack()
            }}
            aria-label={backLabel}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <div className="space-y-0.5">
          <h1 className="font-serif text-xl font-semibold leading-tight tracking-tight">{title}</h1>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>

      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}
