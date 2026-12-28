'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { useSuperAdmin } from '@/hooks/use-super-admin';
import { useTotalUnread } from '@/hooks/use-total-unread';
import { useBrand } from '@/hooks/use-brand';

import {
  Bot,
  CalendarCheck,
  Crown,
  GitBranch,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Radio,
  Settings,
  Shield,
  ShieldCheck,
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

// Per-role chip metadata used in the sidebar's account strip + the
// Members tab roster. Keeping this near both consumers in a single
// place avoids drift between the two surfaces — when a designer
// wants to recolour "agent" rows, this is the one diff.
const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; labelKey: string; className: string }
> = {
  owner: {
    icon: Crown,
    labelKey: 'roleOwner',
    // Amber: scarce, immutable, "the boss" — gets visual emphasis.
    className:
      'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  admin: {
    icon: Shield,
    labelKey: 'roleAdmin',
    // Primary-tinted: significant but not as scarce as owner.
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  agent: {
    icon: UserCog,
    labelKey: 'roleAgent',
    // Neutral slate: the operational default.
    className: 'border-border bg-muted text-foreground',
  },
  viewer: {
    icon: User,
    labelKey: 'roleViewer',
    // Muted slate: read-only role; visually quieter than agent.
    className: 'border-border bg-card text-muted-foreground',
  },
};
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { SupportDialog } from '@/components/layout/support-dialog';
import { toast } from 'sonner';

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

import { useTranslations } from 'next-intl';

export function Sidebar({ open = false, onClose }: SidebarProps) {
  const t = useTranslations('Sidebar');
  const pathname = usePathname();
  const {
    user,
    profile,
    profileLoading,
    account,
    accountRole,
    signOut,
    refreshProfile,
  } = useAuth();
  const totalUnread = useTotalUnread();
  const brand = useBrand();
  const isSuperAdmin = useSuperAdmin();
  const settingsHref =
    accountRole && canEditSettings(accountRole)
      ? '/settings?tab=whatsapp'
      : '/settings?tab=profile';

  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  // Only surface the account-name strip when it actually carries
  // information. A solo user's personal account is named after them
  // (the 017 signup trigger seeds it from `full_name`), so showing it
  // here would just duplicate the user name in the footer below. Once
  // the account is renamed or the user joins a shared account, the
  // name diverges and the strip becomes meaningful — that's the signal
  // we gate on. Wait for the profile fetch to settle first, otherwise
  // the strip flashes in once the row resolves (a layout jump).
  const showAccountStrip =
    !profileLoading && !!account?.name && account.name !== profile?.full_name;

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

  const handleAvailabilityChange = async (isAvailable: boolean) => {
    const targetUserId = profile?.user_id ?? user?.id;
    if (!targetUserId) return;
    setIsUpdatingAvailability(true);
    try {
      const res = await fetch(
        `/api/account/members/${targetUserId}/availability`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_available: isAvailable }),
        }
      );
      if (!res.ok) throw new Error('Failed to update availability');
      await refreshProfile();
      toast.success(
        isAvailable ? t('availabilityOnline') : t('availabilityOffline')
      );
    } catch {
      toast.error(t('availabilityError'));
    } finally {
      setIsUpdatingAvailability(false);
    }
  };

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
        <div className="border-border flex shrink-0 items-center justify-between gap-2 border-b px-4 py-5">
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
            className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-9 w-9 items-center justify-center rounded-md lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="space-y-4">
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
                  <p className="text-muted-foreground/80 px-3 pb-1.5 text-[10px] font-semibold tracking-wider uppercase">
                    {t(group.labelKey)}
                  </p>
                  <ul className="flex flex-col gap-1">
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
                              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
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

          <div className="border-border my-4 border-t" />

          <ul className="flex flex-col gap-1">
            {bottomNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors lg:py-2',
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    {t(item.labelKey as string)}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="text-muted-foreground hover:bg-muted hover:text-foreground flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors lg:py-2"
              >
                <HelpCircle className="h-4 w-4" />
                {t('helpAndSupport')}
              </button>
            </li>
          </ul>
        </nav>

        {/* User section */}
        <div className="border-border shrink-0 border-t p-3">
          {/* Account name display — surfaced only when the account
              name differs from the user's own name (see
              `showAccountStrip`). For a default solo account the two
              match, so we hide it to avoid duplicating the user name
              below; for renamed or shared accounts it tells the user
              which account they're acting in. */}
          {showAccountStrip && account?.name ? (
            <div className="text-muted-foreground mb-2 flex items-center gap-2 px-3 text-xs">
              <UsersRound className="size-3.5 shrink-0" />
              {/* `title=` exposes the full name on hover when it
                  gets truncated (long account names + narrow
                  sidebars). Cheap a11y win. */}
              <span className="truncate" title={account.name}>
                {account.name}
              </span>
              {accountRole
                ? // Always render the chip — owners used to be
                  // invisible here, which made them indistinguishable
                  // from admins at a glance. Now everyone sees their
                  // role (with a colour cue) regardless of tier.
                  (() => {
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
          <DropdownMenu>
            <DropdownMenuTrigger className="hover:bg-muted flex w-full items-center gap-2 rounded-lg px-2 py-1.5 transition-colors focus:outline-none">
              <Avatar className="h-7 w-7">
                {profile?.avatar_url ? (
                  <AvatarImage
                    src={profile.avatar_url}
                    alt={profile.full_name ?? t('defaultAvatar')}
                  />
                ) : null}
                <AvatarFallback className="bg-primary/10 text-primary text-xs">
                  {profile?.full_name?.charAt(0)?.toUpperCase() ??
                    profile?.email?.charAt(0)?.toUpperCase() ??
                    'U'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 text-left">
                <p className="text-foreground truncate text-xs font-medium">
                  {profile?.full_name ?? t('defaultUser')}
                </p>
                <p className="text-muted-foreground truncate text-[10px]">
                  {accountRole
                    ? t(ROLE_CHIP[accountRole].labelKey as string)
                    : ''}
                </p>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              side="top"
              sideOffset={6}
              className="bg-popover text-popover-foreground ring-border min-w-56"
            >
              <DropdownMenuItem
                render={
                  <Link
                    href="/settings?tab=profile"
                    onClick={onClose}
                    className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                  />
                }
              >
                <User className="size-4" />
                {t('menuProfile')}
              </DropdownMenuItem>
              <DropdownMenuItem
                render={
                  <Link
                    href={settingsHref}
                    onClick={onClose}
                    className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                  />
                }
              >
                <Settings className="size-4" />
                {t('menuSettings')}
              </DropdownMenuItem>
              {isSuperAdmin ? (
                <DropdownMenuItem
                  render={
                    <Link
                      href="/super-admin"
                      onClick={onClose}
                      className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                    />
                  }
                >
                  <ShieldCheck className="size-4" />
                  {t('superAdminConsole')}
                </DropdownMenuItem>
              ) : null}
              {accountRole === 'agent' && (
                <div className="flex items-center justify-between px-2 py-1.5 hover:bg-transparent">
                  <span className="pl-1 text-sm font-medium">
                    {t('availability')}
                  </span>
                  <Switch
                    checked={profile?.is_available}
                    disabled={isUpdatingAvailability}
                    onCheckedChange={handleAvailabilityChange}
                  />
                </div>
              )}
              <DropdownMenuSeparator className="bg-border" />
              <DropdownMenuItem
                onClick={signOut}
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              >
                <LogOut className="size-4" />
                {t('menuSignOut')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </>
  );
}
