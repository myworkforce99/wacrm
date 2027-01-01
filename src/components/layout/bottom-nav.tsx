'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useTotalUnread } from '@/hooks/use-total-unread';
import { useBrand } from '@/hooks/use-brand';
import { useMobileNav } from '@/app/(dashboard)/dashboard-shell';
import { canAccessGrowthTools, canEditSettings } from '@/lib/auth/roles';
import { ROLE_CHIP } from '@/lib/navigation/role-badge';
import { SupportDialog } from '@/components/layout/support-dialog';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Users,
  GitBranch,
  CalendarCheck,
  MessageSquare,
  Menu,
  Zap,
  Workflow,
  Radio,
  Bot,
  Settings as SettingsIcon,
  Plug,
  Building,
  Share2,
  UsersRound,
  HelpCircle,
} from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

const mainNavItems = [
  { href: '/dashboard', labelKey: 'dashboard', icon: LayoutDashboard },
  { href: '/contacts', labelKey: 'contacts', icon: Users },
  { href: '/pipelines', labelKey: 'pipelines', icon: GitBranch },
  { href: '/site-visits', labelKey: 'visits', icon: CalendarCheck },
  { href: '/inbox', labelKey: 'inbox', icon: MessageSquare },
];

interface MoreGroupItem {
  href: string;
  labelKey: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  growthTool?: boolean;
}

const moreGroups: Array<{ labelKey: string; items: MoreGroupItem[] }> = [
  {
    labelKey: 'groupSales',
    items: [{ href: '/properties', labelKey: 'properties', icon: Building }],
  },
  {
    labelKey: 'groupGrowth',
    items: [
      {
        href: '/broadcasts',
        labelKey: 'broadcasts',
        icon: Radio,
        growthTool: true,
      },
      {
        href: '/automations',
        labelKey: 'automations',
        icon: Zap,
        growthTool: true,
      },
      { href: '/flows', labelKey: 'flows', icon: Workflow, growthTool: true },
      { href: '/agents', labelKey: 'aiAgents', icon: Bot, growthTool: true },
      { href: '/social-media', labelKey: 'socialMedia', icon: Share2 },
      {
        href: '/integrations',
        labelKey: 'integrations',
        icon: Plug,
        adminOnly: true,
      },
    ],
  },
  {
    labelKey: 'groupAdmin',
    items: [
      { href: '/team', labelKey: 'team', icon: UsersRound, adminOnly: true },
      { href: '/settings', labelKey: 'settings', icon: SettingsIcon },
    ],
  },
];

export function BottomNav() {
  const t = useTranslations('Sidebar');
  const pathname = usePathname();
  const router = useRouter();
  const { pendingPath, navigateTo } = useMobileNav();
  const [moreOpen, setMoreOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const { account, accountRole, profileLoading } = useAuth();
  const brand = useBrand();
  const totalUnread = useTotalUnread();
  const canManageWorkspace = accountRole ? canEditSettings(accountRole) : false;
  const activePath = pendingPath ?? pathname;
  const isMoreRouteActive = moreGroups.some((group) =>
    group.items.some(
      (item) => activePath === item.href || activePath.startsWith(item.href)
    )
  );

  // Prefetch visible "More" sheet destinations when the sheet opens so
  // route payloads & chunks begin warming immediately before tap.
  useEffect(() => {
    if (!moreOpen) return;
    for (const group of moreGroups) {
      for (const item of group.items) {
        if (
          (!item.adminOnly || canManageWorkspace) &&
          (!item.growthTool ||
            (accountRole ? canAccessGrowthTools(accountRole) : false))
        ) {
          const href =
            item.href === '/settings' && !canManageWorkspace
              ? '/settings?tab=profile'
              : item.href;
          router.prefetch(href);
        }
      }
    }
  }, [moreOpen, canManageWorkspace, accountRole, router]);

  const handleLinkNavigation = (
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
    setMoreOpen(false);
    navigateTo(href);
  };

  return (
    <>
      <nav className="bg-background border-border fixed inset-x-0 bottom-0 z-40 flex h-[calc(4rem+env(safe-area-inset-bottom))] min-h-16 items-center justify-around border-t pb-[env(safe-area-inset-bottom)] md:hidden">
        {mainNavItems.map((item) => {
          const isActive =
            activePath === item.href ||
            (item.href !== '/dashboard' && activePath.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={(e) => handleLinkNavigation(e, item.href)}
              className={cn(
                'flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 px-1',
                isActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span className="relative">
                <item.icon className="size-5" />
                {item.href === '/inbox' && totalUnread > 0 && (
                  <span className="bg-primary text-primary-foreground absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </span>
              <span className="w-full truncate text-center text-[10px] font-medium">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {t(item.labelKey as any)}
              </span>
            </Link>
          );
        })}

        {/* More Button */}
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger
            render={
              <button
                className={cn(
                  'flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 px-1',
                  moreOpen || isMoreRouteActive
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              />
            }
          >
            <Menu className="size-5" />
            <span className="w-full truncate text-center text-[10px] font-medium">
              {t('more')}
            </span>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="flex h-[60vh] flex-col rounded-t-2xl px-2"
          >
            <SheetHeader className="border-border/60 shrink-0 border-b px-4 pb-3 text-left">
              <div className="flex items-center justify-between gap-2 pr-8">
                <SheetTitle>{t('more')}</SheetTitle>
                {!profileLoading && (account?.name || accountRole) ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-muted-foreground max-w-[140px] truncate text-xs font-medium">
                      {account?.name ?? brand.appName}
                    </span>
                    {accountRole
                      ? (() => {
                          const meta = ROLE_CHIP[accountRole];
                          const Icon = meta.icon;
                          return (
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wider uppercase ${meta.className}`}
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
            </SheetHeader>
            <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-8">
              {moreGroups.map((group) => {
                const visibleItems = group.items.filter(
                  (item) =>
                    (!item.adminOnly ||
                      (accountRole ? canEditSettings(accountRole) : false)) &&
                    (!item.growthTool ||
                      (accountRole ? canAccessGrowthTools(accountRole) : false))
                );
                if (visibleItems.length === 0) return null;
                const headingKey =
                  group.labelKey === 'groupAdmin' && !canManageWorkspace
                    ? 'groupAccountSupport'
                    : group.labelKey;
                return (
                  <div key={group.labelKey} className="space-y-2.5">
                    <p className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {t(headingKey as any)}
                    </p>
                    <div className="grid grid-cols-3 gap-4">
                      {visibleItems.map((item) => {
                        const isItemActive =
                          activePath === item.href ||
                          activePath.startsWith(item.href);
                        const href =
                          item.href === '/settings' &&
                          accountRole &&
                          !canEditSettings(accountRole)
                            ? '/settings?tab=profile'
                            : item.href;
                        return (
                          <Link
                            key={item.href}
                            href={href}
                            onClick={(e) => handleLinkNavigation(e, href)}
                            className={cn(
                              'flex flex-col items-center gap-2 transition-colors',
                              isItemActive
                                ? 'text-primary'
                                : 'text-muted-foreground hover:text-primary'
                            )}
                          >
                            <div
                              className={cn(
                                'flex h-14 w-14 items-center justify-center rounded-2xl transition-colors',
                                isItemActive
                                  ? 'bg-primary/15 text-primary ring-primary/30 ring-1'
                                  : 'bg-muted/50 hover:bg-muted/80'
                              )}
                            >
                              <item.icon className="size-6" />
                            </div>
                            <span className="text-center text-[11px] font-medium">
                              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                              {t(item.labelKey as any)}
                            </span>
                          </Link>
                        );
                      })}
                      {group.labelKey === 'groupAdmin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            setSupportOpen(true);
                          }}
                          className="text-muted-foreground hover:text-primary flex cursor-pointer flex-col items-center gap-2 transition-colors"
                        >
                          <div className="bg-muted/50 hover:bg-muted/80 flex h-14 w-14 items-center justify-center rounded-2xl transition-colors">
                            <HelpCircle className="size-6" />
                          </div>
                          <span className="text-center text-[11px] font-medium">
                            {t('helpAndSupport')}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </SheetContent>
        </Sheet>
      </nav>
      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </>
  );
}
