'use client';

import { Suspense, useMemo, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';
import { canEditSettings } from '@/lib/auth/roles';
import { Loader2 } from 'lucide-react';
import { SpotIllustration } from '@/components/visuals';
import { SettingsRail } from '@/components/settings/settings-rail';
import { SettingsOverview } from '@/components/settings/settings-overview';
import { ProfileForm } from '@/components/settings/profile-form';
import { SecurityPanel } from '@/components/settings/security-panel';
import { AppearancePanel } from '@/components/settings/appearance-panel';
import { WhatsAppConfig } from '@/components/settings/whatsapp-config';
import { TemplateManager } from '@/components/settings/template-manager';
import { QuickRepliesManager } from '@/components/settings/quick-replies-manager';
import { FieldsAndTagsPanel } from '@/components/settings/fields-and-tags-panel';
import { DealsSettings } from '@/components/settings/deals-settings';
import { MembersTab } from '@/components/settings/members-tab';
import { ApiKeysSettings } from '@/components/settings/api-keys-settings';
import { RoutingSettings } from '@/components/settings/routing-settings';
import { BillingTab } from '@/components/settings/billing-tab';
import { CostSheetConfig } from '@/components/settings/cost-sheet-config';
import { WorkspacePanel } from '@/components/settings/workspace-panel';
import { AuditLogsPanel } from '@/components/settings/audit-logs-panel';
import {
  resolveSection,
  type SettingsSection,
} from '@/components/settings/settings-sections';

// `useSearchParams` opts this page out of static prerendering unless it
// sits under a Suspense boundary. Without one, the production build hits
// the "missing Suspense with CSR bailout" error and the whole page bails
// to client-side rendering — shipping a settings screen whose rail never
// wires up its click handlers. You land on the section the URL carried
// (the account-menu Settings link points at `?tab=whatsapp`) and can't
// navigate away. Mirror the login/signup split: a thin wrapper supplies
// the boundary; the inner component reads the query string.
export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsPageInner />
    </Suspense>
  );
}

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { defaultCurrency, accountRole, profileLoading } = useAuth();
  const { mode } = useTheme();
  const t = useTranslations('Settings');

  const rawTab = searchParams.get('tab');
  const canManageWorkspaceSettings = Boolean(
    accountRole && canEditSettings(accountRole)
  );
  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working. Non-admins landing on `/settings` with
  // no explicit `?tab=` default to their profile section instead of
  // hitting an Access Restricted screen.
  const section: SettingsSection =
    !rawTab && !profileLoading && !canManageWorkspaceSettings
      ? 'profile'
      : resolveSection(rawTab);

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  // Cheap, fetch-free rail hints. The Overview landing carries the
  // full live status/counts; the rail just surfaces the two that are
  // already in context.
  const hints: Partial<Record<SettingsSection, ReactNode>> = useMemo(
    () => ({
      appearance: mode.charAt(0).toUpperCase() + mode.slice(1),
      deals: defaultCurrency,
    }),
    [mode, defaultCurrency]
  );

  const panel: Record<SettingsSection, ReactNode> = {
    overview: <SettingsOverview onSelect={go} />,
    profile: <ProfileForm />,
    security: <SecurityPanel />,
    appearance: <AppearancePanel />,
    whatsapp: <WhatsAppConfig />,
    templates: <TemplateManager />,
    'quick-replies': <QuickRepliesManager />,
    fields: <FieldsAndTagsPanel />,
    deals: <DealsSettings />,
    members: <MembersTab />,
    api: <ApiKeysSettings />,
    routing: <RoutingSettings />,
    billing: <BillingTab />,
    'cost-sheet': <CostSheetConfig />,
    workspace: <WorkspacePanel />,
    'audit-logs': <AuditLogsPanel />,
  };

  const restrictedForUser = !['profile', 'appearance', 'security'].includes(
    section
  );
  if (profileLoading && restrictedForUser) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }
  if (!profileLoading && !canManageWorkspaceSettings && restrictedForUser) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <SpotIllustration
          variant="access-restricted"
          className="mb-4 h-12 w-12 md:h-14 md:w-14"
        />
        <h2 className="mb-2 text-xl font-semibold">
          {t('accessRestrictedTitle')}
        </h2>
        <p className="text-muted-foreground">{t('accessRestrictedDesc')}</p>
        <button
          onClick={() => go('profile')}
          className="text-primary mt-6 hover:underline"
        >
          {t('goToProfile')}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div>
        <h1 className="text-foreground text-2xl font-bold tracking-tight">
          {t('pageTitle')}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('pageDesc')}</p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start">
        <SettingsRail active={section} onSelect={go} hints={hints} />
        <div className="min-w-0">{panel[section]}</div>
      </div>
    </div>
  );
}
