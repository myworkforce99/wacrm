'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useTotalUnread } from '@/hooks/use-total-unread';
import { canEditSettings } from '@/lib/auth/roles';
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
} from 'lucide-react';
import { useState } from 'react';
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

const moreGroups = [
  {
    labelKey: 'groupSales',
    items: [{ href: '/properties', labelKey: 'properties', icon: Building }],
  },
  {
    labelKey: 'groupGrowth',
    items: [
      { href: '/broadcasts', labelKey: 'broadcasts', icon: Radio },
      { href: '/automations', labelKey: 'automations', icon: Zap },
      { href: '/flows', labelKey: 'flows', icon: Workflow },
      { href: '/agents', labelKey: 'aiAgents', icon: Bot },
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
  const [moreOpen, setMoreOpen] = useState(false);
  const { accountRole } = useAuth();
  const totalUnread = useTotalUnread();

  return (
    <>
      <nav className="bg-background border-border fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t pb-[env(safe-area-inset-bottom)] md:hidden">
        {mainNavItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== '/dashboard' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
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
                  'text-muted-foreground hover:text-foreground'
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
            <SheetHeader className="shrink-0 px-4 pb-2 text-left">
              <SheetTitle>{t('more')}</SheetTitle>
            </SheetHeader>
            <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-8">
              {moreGroups.map((group) => {
                const visibleItems = group.items.filter(
                  (item) =>
                    !item.adminOnly ||
                    (accountRole ? canEditSettings(accountRole) : false)
                );
                if (visibleItems.length === 0) return null;
                return (
                  <div key={group.labelKey} className="space-y-2.5">
                    <p className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {t(group.labelKey as any)}
                    </p>
                    <div className="grid grid-cols-3 gap-4">
                      {visibleItems.map((item) => {
                        const isItemActive =
                          pathname === item.href ||
                          pathname.startsWith(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMoreOpen(false)}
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
                    </div>
                  </div>
                );
              })}
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </>
  );
}
