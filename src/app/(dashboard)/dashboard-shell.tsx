'use client';

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useState,
  useTransition,
} from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { PresenceProvider } from '@/hooks/use-presence';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { DashboardPageSkeleton } from '@/components/dashboard/page-skeleton';

interface MobileNavContextValue {
  hideMobileBars: boolean;
  setHideMobileBars: (hide: boolean) => void;
  isNavigating: boolean;
  pendingPath: string | null;
  navigateTo: (href: string) => void;
}

const MobileNavContext = createContext<MobileNavContextValue>({
  hideMobileBars: false,
  setHideMobileBars: () => {},
  isNavigating: false,
  pendingPath: null,
  navigateTo: () => {},
});

export function useMobileNav() {
  return useContext(MobileNavContext);
}
import { Sidebar } from '@/components/layout/sidebar';
import { Header } from '@/components/layout/header';
import { AccountAccessAlert } from '@/components/layout/account-access-alert';
import { MaintenanceBanner } from '@/components/layout/maintenance-banner';
import { PresenceHeartbeat } from '@/components/presence/presence-heartbeat';
import { BrowserNotificationsListener } from '@/components/notifications/browser-notifications-listener';
import { PostCallQuickLogMount } from '@/components/contacts/post-call-sheet';
import { BottomNav } from '@/components/layout/bottom-nav';

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('DashboardShell');

  const [isPending, startTransition] = useTransition();
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const activePendingPath = isPending ? pendingPath : null;

  const isFullBleed = (activePendingPath ?? pathname).startsWith('/inbox');
  const [hideMobileBars, setHideMobileBars] = useState(false);
  const effectiveHideBars = isFullBleed && hideMobileBars && !isPending;

  const navigateTo = useCallback(
    (href: string) => {
      const [targetPath] = href.split('?');
      const currentSearch =
        typeof window !== 'undefined' ? window.location.search : '';
      const currentFull = `${pathname}${currentSearch}`;
      if (
        href === currentFull ||
        (targetPath === pathname && !href.includes('?'))
      ) {
        return;
      }
      setPendingPath(targetPath);
      startTransition(() => {
        router.push(href);
      });
    },
    [pathname, router]
  );

  // Sidebar drawer state — only used on mobile. On lg+ the sidebar is
  // always visible and this stays at `false` (ignored by the component).
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  useEffect(() => {
    if (!loading && !user) {
      const supabase = createClient();
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session) {
          const target =
            typeof window !== 'undefined'
              ? `${window.location.pathname}${window.location.search}`
              : pathname;
          router.push(`/login?next=${encodeURIComponent(target)}`);
        }
      });
    }
  }, [user, loading, router, pathname]);

  if (loading) {
    return (
      <div className="bg-background flex h-full w-full flex-1 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="border-primary h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
          <p className="text-muted-foreground text-sm">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <MobileNavContext.Provider
      value={{
        hideMobileBars,
        setHideMobileBars,
        isNavigating: isPending,
        pendingPath: activePendingPath,
        navigateTo,
      }}
    >
      <div className="bg-background flex min-h-0 w-full flex-1 overflow-hidden print:h-auto print:overflow-visible">
        {/* Reports this tab's online/away presence once we know a user is
            signed in. Headless — renders nothing. */}
        <PresenceHeartbeat />
        {/* Desktop alerts for new customer messages (opt-in via Settings →
            Your profile). Headless — renders nothing. */}
        <BrowserNotificationsListener />
        {/* 5-second post-call quick-log sheet triggered on tel: return. */}
        <PostCallQuickLogMount />

        <div className="lg:flex lg:min-h-0 print:hidden">
          <Sidebar open={sidebarOpen} onClose={closeSidebar} />
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden print:overflow-visible">
          <div className="print:hidden">
            <Header
              onOpenSidebar={() => setSidebarOpen(true)}
              hideMobileBar={effectiveHideBars}
            />
          </div>

          {/* Full-bleed for messaging apps (Inbox) only on mobile (<md).
              For standard scrollable routes, use a block scroll container +
              `min-h-full` inner wrapper carrying the mobile BottomNav spacer
              so flexbox height clamping never clips bottom-most controls behind BottomNav. */}
          <main
            className={cn(
              'min-h-0 flex-1 print:overflow-visible print:p-0',
              isFullBleed
                ? cn(
                    'flex flex-col overflow-hidden p-0 md:px-8 md:py-7',
                    !effectiveHideBars &&
                      'pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-7'
                  )
                : 'overflow-y-auto px-4 pt-5 sm:px-6 md:flex md:flex-col md:px-8 md:py-7'
            )}
          >
            <div
              className={cn(
                'flex flex-col',
                isFullBleed
                  ? 'min-h-0 w-full max-w-none flex-1 md:mx-auto md:max-w-7xl'
                  : 'mx-auto min-h-full w-full max-w-7xl pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:min-h-0 md:flex-1 md:pb-0'
              )}
            >
              {/* Platform incident/maintenance banner (silent when inactive) */}
              <MaintenanceBanner />
              {/* Above every page: writes are being rejected and here's why.
                  Renders nothing unless the account/role failed to resolve. */}
              <AccountAccessAlert />
              {isPending ? (
                <DashboardPageSkeleton
                  label={t('loading')}
                  className={isFullBleed ? 'px-4 py-5 md:p-0' : undefined}
                />
              ) : (
                children
              )}
            </div>
          </main>
          {!effectiveHideBars && (
            <div className="print:hidden">
              <BottomNav />
            </div>
          )}
        </div>
      </div>
    </MobileNavContext.Provider>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <PresenceProvider>
        <DashboardShellInner>{children}</DashboardShellInner>
      </PresenceProvider>
    </AuthProvider>
  );
}
