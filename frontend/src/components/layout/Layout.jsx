import BlockFoundBanner from '@/components/feedback/BlockFoundBanner'
import GlobalTimeRange from '@/components/layout/GlobalTimeRange'
import AppVersion from '@/components/release/AppVersion'
import WhatsNewDialog from '@/components/release/WhatsNewDialog'
import { useTheme } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import { useAuth } from '@/lib/AuthContext'
import {
  BTC_DONATE_ADDRESS,
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
} from '@/lib/projectLinks'
import { isTimeRangeRoute } from '@/lib/timeRange'
import useDocumentTitle from '@/lib/useDocumentTitle'
import { cn } from '@/lib/utils'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  Bell,
  Cpu,
  Home,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

/**
 * App shell design principles (ops / monitoring products):
 * - Persistent left nav for primary destinations (Linear, Vercel, Grafana)
 * - Clear visual hierarchy: brand → primary nav → secondary → account
 * - Active state is calm and scannable (fill + left accent, not neon glow)
 * - Density for daily use; breathing room without empty “marketing” chrome
 * - Header holds context tools (time range), not duplicate identity chrome
 */

const NAV_SECTIONS = [
  {
    id: 'monitor',
    label: 'Monitor',
    items: [
      {
        path: '/',
        label: 'Overview',
        icon: Home,
        match: (p) => p === '/',
      },
      {
        path: '/mining',
        label: 'Mining',
        icon: Cpu,
        match: (p) =>
          p === '/mining' ||
          p.startsWith('/mining/') ||
          p.startsWith('/devices/') ||
          p.startsWith('/bitaxe/') ||
          p.startsWith('/avalon/'),
      },
      {
        path: '/analytics',
        label: 'Analytics',
        icon: TrendingUp,
        match: (p) => p === '/analytics' || p.startsWith('/analytics/'),
      },
      {
        path: '/activity',
        label: 'Activity',
        icon: Bell,
        match: (p) => p === '/activity' || p.startsWith('/activity/'),
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      {
        path: '/settings',
        label: 'Settings',
        icon: Settings,
        match: (p) => p === '/settings' || p.startsWith('/settings/'),
      },
    ],
  },
]

const PAGE_META = {
  '/': {
    title: 'Overview',
  },
  '/mining': {
    title: 'Mining',
  },
  '/analytics': {
    title: 'Analytics',
  },
  '/activity': {
    title: 'Activity',
  },
  '/settings': {
    title: 'Settings',
  },
  '/setup': {
    title: 'Setup guide',
  },
}

function resolvePageMeta(pathname) {
  if (PAGE_META[pathname]) return PAGE_META[pathname]
  if (
    pathname.startsWith('/devices/') ||
    pathname.startsWith('/bitaxe/') ||
    pathname.startsWith('/avalon/')
  ) {
    return { title: 'Miner', isDevice: true }
  }
  for (const [path, meta] of Object.entries(PAGE_META)) {
    if (path !== '/' && pathname.startsWith(path)) return meta
  }
  return { title: 'Dashboard' }
}

const PLACEHOLDER_EMAIL = /@(example\.(com|org|net)|umbrel\.local|localhost)$/i

const FOOTER_LINK = cn(
  'inline-flex h-11 items-center rounded-md px-2.5 text-xs text-muted-foreground outline-none transition-colors hover:bg-accent/60 hover:text-foreground md:h-8',
  'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
)

function isNavActive(item, pathname) {
  return item.match(pathname)
}

export default function Layout({ children }) {
  const location = useLocation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { user, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const showTimeRange = isTimeRangeRoute(location.pathname)
  const page = resolvePageMeta(location.pathname)
  useDocumentTitle(location.pathname, page.title)

  const handleLogout = async () => {
    try {
      await logout()
    } catch (error) {
      console.error('Logout error:', error)
    }
    window.location.href = '/login'
  }

  const cycleTheme = () => {
    const order = ['dark', 'light', 'system']
    const idx = order.indexOf(theme)
    setTheme(order[(idx + 1) % order.length])
  }

  const ThemeIcon = theme === 'light' ? Sun : Moon
  const themeLabel =
    theme === 'system' ? 'Theme: system' : theme === 'light' ? 'Theme: light' : 'Theme: dark'

  // Installs without a real address get a placeholder one, which says nothing
  const email = PLACEHOLDER_EMAIL.test(user?.email || '') ? null : user?.email

  // The drawer traps focus, so it must not stay open when the sidebar takes over
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)')
    const close = () => desktop.matches && setMobileMenuOpen(false)
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])

  const copyDonateAddress = async () => {
    try {
      await navigator.clipboard.writeText(BTC_DONATE_ADDRESS)
      toast({ title: 'Address copied', description: 'BTC donate address copied to clipboard' })
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Could not copy the donate address',
        variant: 'destructive',
      })
    }
  }

  const sidebar = (inDrawer) => (
    <>
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/80 px-4">
        <Link
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          className="group flex min-w-0 items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <img
            src="/logo.svg"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md object-cover"
            draggable={false}
          />
          <span className="truncate text-sm font-semibold tracking-tight text-foreground">
            MinerSentinel
          </span>
        </Link>
        {inDrawer && (
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto shrink-0 md:hidden"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogPrimitive.Close>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
        <div className="space-y-5">
          {NAV_SECTIONS.map((section) => (
            <div key={section.id}>
              <p className="mb-1 px-2.5 text-xs font-medium text-muted-foreground">
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon
                  const active = isNavActive(item, location.pathname)
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        onClick={() => setMobileMenuOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'group relative flex h-11 items-center gap-2.5 rounded-md px-2.5 text-sm outline-none transition-colors md:h-9',
                          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                          active
                            ? 'bg-accent font-medium text-foreground'
                            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                        )}
                      >
                        {/* Active rail — subtle orientation cue */}
                        <span
                          className={cn(
                            'absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full transition-opacity',
                            active ? 'bg-primary opacity-100' : 'opacity-0',
                          )}
                          aria-hidden
                        />
                        <Icon
                          className={cn(
                            'h-[15px] w-[15px] shrink-0 transition-opacity',
                            active ? 'opacity-100' : 'opacity-70 group-hover:opacity-100',
                          )}
                          strokeWidth={1.75}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      {/* Account, support and version */}
      <div className="shrink-0 border-t border-border/80 p-3">
        <div className="flex items-center gap-1">
          <Link
            to="/settings?tab=users"
            onClick={() => setMobileMenuOpen(false)}
            title="Your account"
            className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md px-2.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
          >
            <p className="truncate text-sm font-medium leading-tight text-foreground">
              {user?.username || 'User'}
            </p>
            {email && (
              <p className="truncate text-xs leading-tight text-muted-foreground" title={email}>
                {email}
              </p>
            )}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground"
            onClick={cycleTheme}
            title={themeLabel}
            aria-label={themeLabel}
          >
            <ThemeIcon className="h-4 w-4" strokeWidth={1.75} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </div>
        <div className="mt-1 flex flex-wrap items-center">
          <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" title="View on GitHub" className={FOOTER_LINK}>
            GitHub
          </a>
          <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer" title="Report an issue" className={FOOTER_LINK}>
            Report issue
          </a>
          <button
            type="button"
            className={FOOTER_LINK}
            onClick={copyDonateAddress}
            title="Copy BTC donate address"
            aria-label="Copy BTC donate address"
          >
            Donate
          </button>
        </div>
        <AppVersion className="mt-1 block px-2.5" />
      </div>
    </>
  )

  return (
    <div className="min-h-screen bg-background safe-top safe-bottom">
      <WhatsNewDialog />

      {/* Desktop sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border/80',
          'bg-muted/30 dark:bg-muted/20',
          'md:flex',
        )}
      >
        {sidebar(false)}
      </aside>

      {/* Main column */}
      <div className="md:pl-60">
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background">
          <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-2 px-3 sm:gap-4 md:px-6 lg:px-8">
            <DialogPrimitive.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <DialogPrimitive.Trigger asChild>
                <Button variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label="Open menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </DialogPrimitive.Trigger>
              <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60 md:hidden" />
                <DialogPrimitive.Content
                  aria-describedby={undefined}
                  className="safe-top safe-bottom fixed inset-y-0 left-0 z-50 flex w-[min(16.5rem,85vw)] flex-col border-r bg-background shadow-xl md:hidden"
                >
                  <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
                  {sidebar(true)}
                </DialogPrimitive.Content>
              </DialogPrimitive.Portal>
            </DialogPrimitive.Root>
            {/* A miner page has its own H1 and breadcrumb */}
            {page.isDevice ? (
              <div className="flex-1" />
            ) : (
              <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight text-foreground md:text-2xl">
                {page.title}
              </h1>
            )}
            {showTimeRange && <GlobalTimeRange className="shrink-0" />}
          </div>
        </header>

        <main tabIndex={-1} className="mx-auto max-w-screen-2xl p-4 outline-none sm:p-6 lg:p-8">
          <BlockFoundBanner />
          {children}
        </main>
      </div>
    </div>
  )
}
