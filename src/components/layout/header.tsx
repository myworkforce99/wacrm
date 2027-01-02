'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useSuperAdmin } from '@/hooks/use-super-admin';
import { canEditSettings } from '@/lib/auth/roles';
import { cn } from '@/lib/utils';
import {
  HelpCircle,
  LogOut,
  Menu,
  Settings as SettingsIcon,
  ShieldCheck,
  User,
  Search,
  ChevronDown,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ModeToggle } from '@/components/layout/mode-toggle';
import { CommandPalette } from '@/components/layout/command-palette';
import { NotificationPopover } from '@/components/layout/notification-popover';
import { SupportDialog } from '@/components/layout/support-dialog';
import { getPageTitleKey } from '@/lib/navigation/page-titles';
import { useMobileNav } from '@/app/(dashboard)/dashboard-shell';

interface HeaderProps {
  /** Wired to the shell's drawer state. Used only on mobile — the
   *  hamburger button is hidden on lg+. */
  onOpenSidebar?: () => void;
  /** Hides the top bar on mobile (< md) when a full-bleed view (e.g.
   *  active Inbox thread) renders its own header. */
  hideMobileBar?: boolean;
}

export function Header({ onOpenSidebar, hideMobileBar = false }: HeaderProps) {
  const t = useTranslations('Header');
  const pathname = usePathname();
  const { pendingPath, navigateTo } = useMobileNav();
  const { user, profile, accountRole, signOut, refreshProfile } = useAuth();
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [isApplePlatform, setIsApplePlatform] = useState(false);
  const isSuperAdmin = useSuperAdmin();
  const settingsHref =
    accountRole && canEditSettings(accountRole)
      ? '/settings?tab=whatsapp'
      : '/settings?tab=profile';

  useEffect(() => {
    const platform =
      typeof navigator !== 'undefined'
        ? `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
        : '';
    const isApple = /Mac|iPod|iPhone|iPad/i.test(platform);
    const timer = setTimeout(() => {
      setIsApplePlatform(isApple);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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
  const titleKey = getPageTitleKey(pendingPath ?? pathname);

  const handleMenuLinkClick = (
    e: MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    e.preventDefault();
    navigateTo(href);
  };

  const metadataName =
    typeof user?.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name.trim()
      : '';
  const displayName = profile?.full_name || metadataName || null;
  const displayEmail = profile?.email ?? user?.email ?? '';

  const initial =
    displayName?.charAt(0)?.toUpperCase() ??
    displayEmail?.charAt(0)?.toUpperCase() ??
    'U';

  return (
    <header
      className={cn(
        'border-border bg-card sticky top-0 z-40 shrink-0 items-center justify-between gap-2 border-b px-3 pt-[env(safe-area-inset-top)] md:grid md:h-[60px] md:grid-cols-[1fr_minmax(0,24rem)_1fr] md:gap-3 md:px-6 md:py-2',
        'h-[calc(3.75rem+env(safe-area-inset-top))]',
        hideMobileBar ? 'hidden md:grid' : 'flex'
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5 md:gap-2">
        {/* Hamburger — tablet only (`md` to `<lg`). On mobile `<md`, navigation lives in BottomNav's bottom-right "More" modal so only one menu trigger appears. */}
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label={t('openMenu')}
          className="text-muted-foreground hover:bg-muted hover:text-foreground hidden h-11 w-11 shrink-0 items-center justify-center rounded-md transition-colors md:flex lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-foreground truncate text-base font-semibold sm:text-lg">
          {t(titleKey as string)}
        </h1>
      </div>

      {/* Center: Global search locked to exact grid center on md+ */}
      <div className="hidden w-full justify-center md:flex">
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="border-border bg-muted/60 hover:bg-muted text-muted-foreground focus:ring-primary/30 flex h-9 w-full max-w-sm items-center justify-between rounded-lg border px-3 py-1.5 text-sm transition-colors focus:ring-2 focus:outline-none"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Search className="text-muted-foreground size-4 shrink-0" />
            <span className="truncate">{t('searchPlaceholder')}</span>
          </div>
          <kbd className="border-border bg-card text-muted-foreground inline-flex h-5 shrink-0 items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-medium select-none">
            {isApplePlatform ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-2">
        {isSuperAdmin ? (
          <Link
            href="/super-admin"
            aria-label={t('superAdminConsole')}
            title={t('superAdminConsole')}
            className="text-primary hover:bg-muted flex h-11 w-11 items-center justify-center rounded-md transition-colors md:hidden"
          >
            <ShieldCheck className="h-4 w-4" />
          </Link>
        ) : null}

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          aria-label={t('commandSearchTitle')}
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-11 w-11 items-center justify-center rounded-md transition-colors md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        <NotificationPopover />

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t('openAccountMenu')}
            className="hover:bg-muted flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2 py-1.5 transition-colors focus:outline-none md:h-9 md:min-w-0"
          >
            <Avatar className="h-7 w-7">
              {profile?.avatar_url ? (
                <AvatarImage
                  src={profile.avatar_url}
                  alt={profile.full_name ?? t('defaultAvatar')}
                />
              ) : null}
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                {initial}
              </AvatarFallback>
            </Avatar>
            <span className="text-foreground hidden text-sm font-medium md:block">
              {displayName?.split(' ')[0] ?? t('defaultUser')}
            </span>
            <ChevronDown className="text-muted-foreground hidden size-3.5 md:block" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="bg-popover text-popover-foreground ring-border min-w-56"
          >
            <div className="px-2 py-1.5">
              <p className="text-foreground truncate text-sm font-medium">
                {displayName ?? t('defaultUser')}
              </p>
              <p className="text-muted-foreground truncate text-xs">
                {displayEmail}
              </p>
            </div>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              render={
                <Link
                  href="/settings?tab=profile"
                  onClick={(e) =>
                    handleMenuLinkClick(e, '/settings?tab=profile')
                  }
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
                  onClick={(e) => handleMenuLinkClick(e, settingsHref)}
                  className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                />
              }
            >
              <SettingsIcon className="size-4" />
              {t('menuSettings')}
            </DropdownMenuItem>
            {isSuperAdmin ? (
              <DropdownMenuItem
                render={
                  <Link
                    href="/super-admin"
                    onClick={(e) => handleMenuLinkClick(e, '/super-admin')}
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
            <div className="flex items-center justify-between px-2 py-1.5 hover:bg-transparent">
              <span className="pl-1 text-sm font-medium">{t('theme')}</span>
              <ModeToggle />
            </div>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              onClick={() => setSupportOpen(true)}
              className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
            >
              <HelpCircle className="size-4" />
              {t('helpAndSupport')}
            </DropdownMenuItem>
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
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </header>
  );
}
