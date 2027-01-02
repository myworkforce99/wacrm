'use client';

import { Suspense, useMemo, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';
import { canEditSettings, canManageBilling } from '@/lib/auth/roles';
import { Loader2 } from 'lucide-react';
import { SpotIllustration } from '@/components/visuals';
import { PageHeader } from '@/components/layout/page-header';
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
import { ChannelPartnersTab } from '@/components/settings/channel-partners-tab';
import {
  resolveSection,
  SECTION_META,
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
  const canManageBillingSettings = Boolean(
    accountRole && canManageBilling(accountRole)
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
    'channel-partners': <ChannelPartnersTab />,
    workspace: <WorkspacePanel />,
    'audit-logs': <AuditLogsPanel />,
  };

  const sectionMeta = SECTION_META[section];
  const restrictedForUser =
    Boolean(sectionMeta.adminOnly && !canManageWorkspaceSettings) ||
    Boolean(sectionMeta.ownerOnly && !canManageBillingSettings);
  const needsRoleCheck = Boolean(
    sectionMeta.adminOnly || sectionMeta.ownerOnly
  );
  if (profileLoading && needsRoleCheck) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }
  if (!profileLoading && restrictedForUser) {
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
          onClick={() =>
            go(canManageWorkspaceSettings ? 'overview' : 'profile')
          }
          className="text-primary mt-6 hover:underline"
        >
          {canManageWorkspaceSettings
            ? t('sections.overview')
            : t('goToProfile')}
        </button>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        subtitle={
          canManageWorkspaceSettings ? t('pageDesc') : t('pageDescPersonal')
        }
      />

      <div className="mt-2 grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start">
        <SettingsRail active={section} onSelect={go} hints={hints} />
        <div className="min-w-0">{panel[section]}</div>
      </div>
    </div>
  );
}
