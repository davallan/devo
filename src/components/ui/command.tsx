import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Command as CommandPrimitive, defaultFilter } from 'cmdk'
import { Search, X } from 'lucide-react'
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import { useIsMobile } from '@/hooks/useIsMobile'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function normalizedCommandFilter(value: string, search: string, keywords?: string[]): number {
  const normalizedSearch = search.trim().replace(/\s+/g, ' ')
  if (!normalizedSearch) return 1
  return defaultFilter(value, normalizedSearch, keywords)
}

const Command = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    filter={normalizedCommandFilter}
    className={cn(
      'flex h-full w-full flex-col overflow-hidden bg-popover text-popover-foreground sm:rounded-xl',
      className,
    )}
    {...props}
  />
))
Command.displayName = CommandPrimitive.displayName

interface CommandDialogProps extends React.ComponentPropsWithoutRef<typeof Dialog> {
  title?: string
  description?: string
  commandProps?: React.ComponentPropsWithoutRef<typeof CommandPrimitive>
  mobileFooterAction?: React.ReactNode
  children?: React.ReactNode
}

/**
 * Full-screen on mobile with thumb-reachable bottom-right floating controls,
 * and a centered top-anchored floating modal on desktop (⌘K).
 */
function CommandDialog({
  title = 'Command Palette',
  description = 'Jump to Scripture, navigate, or run quick actions.',
  commandProps,
  mobileFooterAction,
  children,
  ...props
}: CommandDialogProps) {
  const isMobile = useIsMobile()
  const contentRef = React.useRef<HTMLDivElement | null>(null)

  return (
    <Dialog {...props}>
      <DialogPortal>
        <DialogOverlay className="command-overlay bg-transparent backdrop-blur-none sm:bg-black/50 sm:backdrop-blur-sm dark:sm:bg-black/65" />
        <DialogPrimitive.Content
          ref={contentRef}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            if (isMobile) {
              event.preventDefault()
              contentRef.current?.focus({ preventScroll: true })
            }
          }}
          className={cn(
            'command-dialog-surface fixed inset-0 z-50 flex h-dvh w-full flex-col overflow-hidden bg-transparent pt-safe text-foreground focus:outline-none sm:inset-auto sm:left-1/2 sm:top-[14vh] sm:h-auto sm:max-h-[min(32rem,calc(100dvh-1.5rem))] sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:border-border/80 sm:bg-popover sm:pt-0 sm:shadow-2xl dark:sm:border-foreground/15',
          )}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          <Command
            disablePointerSelection={isMobile}
            {...commandProps}
            className={cn(
              'bg-transparent [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground',
              commandProps?.className,
            )}
          >
            {children}
          </Command>
          <div className="command-mobile-close absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] right-4 z-10 flex items-center gap-2 sm:hidden">
            {mobileFooterAction}
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                onClick={() => hapticTap()}
                aria-label="Close command palette"
                className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-border/80 bg-popover/95 text-foreground shadow-lg backdrop-blur-md transition-all hover:bg-accent active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-foreground/15"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}

interface CommandInputProps
  extends Omit<React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input>, 'asChild'> {
  onClear?: () => void
  leading?: React.ReactNode
  trailing?: React.ReactNode
}

const CommandInput = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.Input>,
  CommandInputProps
>(({ className, value, onValueChange, onClear, leading, trailing, autoFocus, ...props }, ref) => {
  const isMobile = useIsMobile()

  return (
    <div
      className="flex items-center gap-2 border-b border-border/70 px-4 py-1 sm:px-3.5 sm:py-0"
      cmdk-input-wrapper=""
    >
      {leading ?? (
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <CommandPrimitive.Input ref={ref} asChild value={value} onValueChange={onValueChange}>
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          name="command-palette-search"
          autoFocus={isMobile ? false : autoFocus}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          data-form-type="other"
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          className={cn(
            'flex h-12 min-w-0 flex-1 bg-transparent py-3 text-base text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
            className,
          )}
          {...props}
        />
      </CommandPrimitive.Input>
      {typeof value === 'string' && value.length > 0 && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {trailing}
      <kbd className="hidden shrink-0 rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground sm:inline-block">
        ESC
      </kbd>
    </div>
  )
})
CommandInput.displayName = CommandPrimitive.Input.displayName

const CommandList = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn(
      'min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] pt-2 sm:p-1.5',
      className,
    )}
    {...props}
  />
))
CommandList.displayName = CommandPrimitive.List.displayName

const CommandEmpty = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.Empty>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Empty
    ref={ref}
    className={cn('py-8 text-center text-sm text-muted-foreground', className)}
    {...props}
  />
))
CommandEmpty.displayName = CommandPrimitive.Empty.displayName

const CommandGroup = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group
    ref={ref}
    className={cn('overflow-hidden py-1 text-foreground', className)}
    {...props}
  />
))
CommandGroup.displayName = CommandPrimitive.Group.displayName

const CommandSeparator = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Separator
    ref={ref}
    className={cn('-mx-1.5 my-1 h-px bg-border/70', className)}
    {...props}
  />
))
CommandSeparator.displayName = CommandPrimitive.Separator.displayName

const CommandItem = React.forwardRef<
  React.ComponentRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex min-h-[42px] cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm outline-none transition-colors [-webkit-tap-highlight-color:transparent] data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 sm:min-h-0 sm:py-2 sm:data-[selected=true]:bg-accent sm:data-[selected=true]:text-accent-foreground',
      className,
    )}
    {...props}
  />
))
CommandItem.displayName = CommandPrimitive.Item.displayName

function CommandShortcut({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn('ml-auto text-xs tracking-wide text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
}
