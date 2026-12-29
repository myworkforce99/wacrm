'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { useTotalUnread } from '@/hooks/use-total-unread';
import { useBrand } from '@/hooks/use-brand';

import {
  Bot,
  CalendarCheck,
  Crown,
  GitBranch,
  LayoutDashboard,
  MessageSquare,
  Radio,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  UsersRound,
  Workflow,
  X,
  Zap,
  Building,
  Plug,
  Share2,
  HelpCircle,
} from 'lucide-react';
import type { AccountRole } from '@/lib/auth/roles';
import { canEditSettings } from '@/lib/auth/roles';
import { SupportDialog } from '@/components/layout/support-dialog';

// Per-role chip metadata used in the sidebar's workspace strip.
const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; labelKey: string; className: string }
> = {
  owner: {
    icon: Crown,
    labelKey: 'roleOwner',
    className:
      'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  admin: {
    icon: Shield,
    labelKey: 'roleAdmin',
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  agent: {
    icon: UserCog,
    labelKey: 'roleAgent',
    className: 'border-border bg-muted text-foreground',
  },
  viewer: {
    icon: User,
    labelKey: 'roleViewer',
    className: 'border-border bg-card text-muted-foreground',
  },
};

interface NavItem {
  href: string;
  labelKey: string;
  icon: typeof LayoutDashboard;
  group: 'sales' | 'growth' | 'admin';
  /**
   * When true, only visible to owner and admin roles.
   */
  adminOnly?: boolean;
}

const navItems: NavItem[] = [
  {
    href: '/dashboard',
    labelKey: 'dashboard',
    icon: LayoutDashboard,
    group: 'sales',
  },
  { href: '/inbox', labelKey: 'inbox', icon: MessageSquare, group: 'sales' },
  { href: '/contacts', labelKey: 'contacts', icon: Users, group: 'sales' },
  {
    href: '/site-visits',
    labelKey: 'visits',
    icon: CalendarCheck,
    group: 'sales',
  },
  {
    href: '/pipelines',
    labelKey: 'pipelines',
    icon: GitBranch,
    group: 'sales',
  },
  {
    href: '/properties',
    labelKey: 'properties',
    icon: Building,
    group: 'sales',
  },
  { href: '/broadcasts', labelKey: 'broadcasts', icon: Radio, group: 'growth' },
  { href: '/automations', labelKey: 'automations', icon: Zap, group: 'growth' },
  { href: '/flows', labelKey: 'flows', icon: Workflow, group: 'growth' },
  { href: '/agents', labelKey: 'aiAgents', icon: Bot, group: 'growth' },
  {
    href: '/social-media',
    labelKey: 'socialMedia',
    icon: Share2,
    group: 'growth',
  },
  {
    href: '/integrations',
    labelKey: 'integrations',
    icon: Plug,
    group: 'growth',
    adminOnly: true,
  },
  {
    href: '/team',
    labelKey: 'team',
    icon: UsersRound,
    group: 'admin',
    adminOnly: true,
  },
];

const NAV_GROUPS: Array<{ id: NavItem['group']; labelKey: string }> = [
  { id: 'sales', labelKey: 'groupSales' },
  { id: 'growth', labelKey: 'groupGrowth' },
  { id: 'admin', labelKey: 'groupAdmin' },
];

const bottomNavItems = [
  { href: '/settings', labelKey: 'settings', icon: Settings },
];

interface SidebarProps {
  /** Controlled on mobile by the Header's hamburger button. Ignored on lg+. */
  open?: boolean;
  onClose?: () => void;
}

export function Sidebar({ open = false, onClose }: SidebarProps) {
  const t = useTranslations('Sidebar');
  const pathname = usePathname();
  const { profileLoading, account, accountRole } = useAuth();
  const totalUnread = useTotalUnread();
  const brand = useBrand();
  const [supportOpen, setSupportOpen] = useState(false);

  // Close the drawer when route changes — users opened it to navigate,
  // so once they pick a destination the drawer should get out of the way.
  useEffect(() => {
    onClose?.();
    // Only pathname drives this — onClose identity doesn't need to re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Lock body scroll and allow Escape to close while the drawer is open on
  // mobile. No-ops on desktop because the sidebar isn't positioned there.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <>
      {/* Backdrop — only exists on mobile and only when open. Clicking
          it closes the drawer. Hidden from lg+ since the sidebar is
          part of the main flex row there. */}
      <button
        type="button"
        aria-label={t('closeMenu')}
        onClick={onClose}
        className={cn(
          'bg-background/70 fixed inset-0 z-40 backdrop-blur-sm transition-opacity lg:hidden',
          open
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        )}
      />

      <aside
        className={cn(
          'border-border bg-sidebar fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r transition-transform duration-200 ease-out will-change-transform lg:static lg:z-0 lg:h-full lg:translate-x-0 lg:transition-none',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label={t('primaryNav')}
      >
        <div className="border-border flex h-[52px] shrink-0 items-center justify-between gap-2 border-b px-4">
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold">
              {brand.appMonogram}
            </div>
            <span className="text-foreground text-base font-semibold">
              {brand.appName}
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeMenu')}
            className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-11 w-11 items-center justify-center rounded-md lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main navigation — compact vertical rhythm so all items + Settings +
            Help & support fit comfortably on 1080p / 900px viewports without clipping. */}
        <nav className="flex-1 overflow-y-auto px-3 py-2.5">
          <div className="space-y-3">
            {NAV_GROUPS.map((group) => {
              const items = navItems.filter(
                (item) =>
                  item.group === group.id &&
                  (!item.adminOnly ||
                    (accountRole && canEditSettings(accountRole)))
              );
              if (items.length === 0) return null;

              return (
                <div key={group.id}>
                  <p className="text-muted-foreground/80 px-3 pb-1 text-[10px] font-semibold tracking-wider uppercase">
                    {t(group.labelKey)}
                  </p>
                  <ul className="flex flex-col gap-0.5">
                    {items.map((item) => {
                      const isActive =
                        pathname === item.href ||
                        (item.href !== '/dashboard' &&
                          pathname.startsWith(item.href));

                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            className={cn(
                              'flex min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors lg:min-h-0',
                              isActive
                                ? 'bg-primary/10 text-primary'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            )}
                          >
                            <item.icon className="h-4 w-4 shrink-0" />
                            <span>{t(item.labelKey as string)}</span>
                            {item.href === '/inbox' && totalUnread > 0 && (
                              <span className="bg-primary text-primary-foreground ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold">
                                {totalUnread > 99 ? '99+' : totalUnread}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </nav>

        {/* Pinned footer utilities + single workspace/role strip */}
        <div className="border-border shrink-0 border-t px-3 py-2.5">
          <ul className="flex flex-col gap-0.5">
            {bottomNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors lg:min-h-0',
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span>{t(item.labelKey as string)}</span>
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="text-muted-foreground hover:bg-muted hover:text-foreground flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors lg:min-h-0"
              >
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>{t('helpAndSupport')}</span>
              </button>
            </li>
          </ul>

          {!profileLoading && (account?.name || accountRole) ? (
            <div className="border-border text-muted-foreground mt-2 flex items-center gap-2 border-t px-2 pt-2.5 text-xs">
              <UsersRound className="size-3.5 shrink-0" />
              <span
                className="text-foreground truncate font-medium"
                title={account?.name ?? brand.appName}
              >
                {account?.name ?? brand.appName}
              </span>
              {accountRole
                ? (() => {
                    const meta = ROLE_CHIP[accountRole];
                    const Icon = meta.icon;
                    return (
                      <span
                        className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium tracking-wider uppercase ${meta.className}`}
                      >
                        <Icon className="size-3" />
                        {t(meta.labelKey as string)}
                      </span>
                    );
                  })()
                : null}
            </div>
          ) : null}
        </div>
      </aside>
      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </>
  );
}
