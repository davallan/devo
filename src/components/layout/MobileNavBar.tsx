import { Link } from '@tanstack/react-router'
import { PRIMARY_NAV_ITEMS } from '@/components/layout/navItems'
import { hapticTap } from '@/lib/haptics'

export function MobileNavBar() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 backdrop-blur-md pb-safe sm:hidden">
      <div className="mx-auto grid h-14 max-w-md grid-cols-3">
        {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            onClick={() => hapticTap()}
            className="flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors"
            activeProps={{ className: 'text-primary' }}
            inactiveProps={{ className: 'text-muted-foreground' }}
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  )
}
