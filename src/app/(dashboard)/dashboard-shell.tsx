'use client';

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { PresenceProvider } from '@/hooks/use-presence';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

interface MobileNavContextValue {
  hideMobileBars: boolean;
  setHideMobileBars: (hide: boolean) => void;
}

const MobileNavContext = createContext<MobileNavContextValue>({
  hideMobileBars: false,
  setHideMobileBars: () => {},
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
import { BottomNav } from '@/components/layout/bottom-nav';

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('DashboardShell');

  const isFullBleed = pathname.startsWith('/inbox');
  const [hideMobileBars, setHideMobileBars] = useState(false);
  const effectiveHideBars = isFullBleed && hideMobileBars;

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
    <MobileNavContext.Provider value={{ hideMobileBars, setHideMobileBars }}>
      <div className="bg-background flex min-h-0 w-full flex-1 overflow-hidden print:h-auto print:overflow-visible">
        {/* Reports this tab's online/away presence once we know a user is
            signed in. Headless — renders nothing. */}
        <PresenceHeartbeat />
        {/* Desktop alerts for new customer messages (opt-in via Settings →
            Your profile). Headless — renders nothing. */}
        <BrowserNotificationsListener />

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
              On md+ (desktop/tablet), keep the standard padding and max-w-7xl container to follow the shared design language. */}
          <main
            className={cn(
              'flex min-h-0 flex-1 flex-col print:overflow-visible print:p-0',
              isFullBleed
                ? 'overflow-hidden p-0 md:px-8 md:py-7'
                : 'overflow-y-auto px-4 py-5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:px-6 md:px-8 md:py-7'
            )}
          >
            <div
              className={cn(
                'flex min-h-0 flex-1 flex-col',
                isFullBleed
                  ? 'w-full max-w-none md:mx-auto md:max-w-7xl'
                  : 'mx-auto w-full max-w-7xl'
              )}
            >
              {/* Platform incident/maintenance banner (silent when inactive) */}
              <MaintenanceBanner />
              {/* Above every page: writes are being rejected and here's why.
                  Renders nothing unless the account/role failed to resolve. */}
              <AccountAccessAlert />
              {children}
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
