import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const BottomDrawer = DialogPrimitive.Root
const BottomDrawerTrigger = DialogPrimitive.Trigger
const BottomDrawerPortal = DialogPrimitive.Portal
const BottomDrawerClose = DialogPrimitive.Close

const BottomDrawerContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    showClose?: boolean
  }
>(({ className, children, showClose = true, ...props }, ref) => (
  <BottomDrawerPortal>
    <DialogPrimitive.Content
      ref={ref}
      onOpenAutoFocus={(e) => {
        // Keep focus/scroll position in the passage when selecting verses or sentences
        e.preventDefault()
      }}
      className={cn(
        'animate-slide-in-bottom fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-lg rounded-t-2xl border border-b-0 border-border/80 bg-popover/95 px-4 pt-2.5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-popover-foreground shadow-2xl backdrop-blur-md focus:outline-none dark:border-foreground/15',
        className,
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted-foreground/25"
      />
      {children}
      {showClose && (
        <DialogPrimitive.Close className="absolute right-3.5 top-3.5 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </BottomDrawerPortal>
))
BottomDrawerContent.displayName = 'BottomDrawerContent'

const BottomDrawerTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-sm font-semibold leading-tight text-primary', className)}
    {...props}
  />
))
BottomDrawerTitle.displayName = 'BottomDrawerTitle'

const BottomDrawerDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-xs text-muted-foreground', className)}
    {...props}
  />
))
BottomDrawerDescription.displayName = 'BottomDrawerDescription'

export {
  BottomDrawer,
  BottomDrawerClose,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerPortal,
  BottomDrawerTitle,
  BottomDrawerTrigger,
}
