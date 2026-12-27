import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  EmptyIllustration,
  ErrorIllustration,
  PageBannerIllustration,
  PropertyPlaceholder,
  OnboardingIllustration,
  CardBackdrop,
  SpotIllustration,
  ContactAvatarFallback,
  type EmptyIllustrationVariant,
  type ErrorIllustrationVariant,
  type PageBannerVariant,
  type CardBackdropMotif,
  type OnboardingIllustrationVariant,
  type SpotIllustrationVariant,
} from './index';

const ALL_EMPTY_VARIANTS: EmptyIllustrationVariant[] = [
  'todays-visits',
  'conversations-chart',
  'response-time',
  'agents-playground',
  'api-upgrade',
  'pending-invitations',
  'audit-logs',
  'properties-empty',
  'site-visits-empty',
  'flows-empty',
  'automations-empty',
  'broadcasts-empty',
  'social-accounts-empty',
  'social-posts-empty',
  'notifications-empty',
  'notifications-unread-empty',
  'contacts-empty',
  'pipelines-empty',
  'team-empty',
  'inbox-empty',
  'activity-empty',
  'lead-source-empty',
  'recent-leads-empty',
  'tasks-empty',
  'kanban-stage-empty',
  'logs-empty',
  'runs-empty',
  'recipients-empty',
  'templates-empty',
  'quick-replies-empty',
  'ai-knowledge-empty',
  'routing-rules-empty',
  'api-keys-empty',
  'tags-empty',
  'billing-gate',
  'invite-pending',
  'super-admin-empty',
];

const ALL_ERROR_VARIANTS: ErrorIllustrationVariant[] = [
  'offline',
  'reset-expired',
  'generic-error',
  'not-found',
  'invite-invalid',
];

const ALL_BANNER_VARIANTS: PageBannerVariant[] = [
  'dashboard-welcome',
  'universal-email',
  'landing-hero',
  'agents-hub',
  'broadcasts-hub',
  'automations-hub',
  'flows-hub',
  'social-hub',
];

const ALL_BACKDROP_MOTIFS: CardBackdropMotif[] = [
  'active-leads',
  'site-visits',
  'action-items',
  'new-contacts',
  'open-deals',
  'messages-sent',
  'win-rate',
  'response-sla',
  'scheduled-posts',
  'team-capacity',
];

const ALL_ONBOARDING_VARIANTS: OnboardingIllustrationVariant[] = [
  'contacts-import',
  'whatsapp-connect',
];

const ALL_SPOT_VARIANTS: SpotIllustrationVariant[] = [
  'overdue-alert',
  'workspace-unlinked',
  'whatsapp-disconnected',
  'access-restricted',
  'onboarding-complete',
];

describe('wacrm visuals library (chat set)', () => {
  it('renders every EmptyIllustration variant with viewBox and aria-hidden', () => {
    for (const variant of ALL_EMPTY_VARIANTS) {
      const html = renderToStaticMarkup(
        <EmptyIllustration variant={variant} />
      );
      expect(html, `variant ${variant}`).toContain('<svg');
      expect(html, `variant ${variant}`).toContain('viewBox=');
      expect(html, `variant ${variant}`).toContain('aria-hidden="true"');
    }
  });

  it('renders localized title when EmptyIllustration is non-decorative', () => {
    const html = renderToStaticMarkup(
      <EmptyIllustration
        variant="properties-empty"
        decorative={false}
        title="No properties"
      />
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('<title>No properties</title>');
  });

  it('renders all ErrorIllustration, PageBanner, Onboarding, CardBackdrop, PropertyPlaceholder, Spot, and Avatar visuals', () => {
    for (const variant of ALL_ERROR_VARIANTS) {
      expect(
        renderToStaticMarkup(<ErrorIllustration variant={variant} />)
      ).toContain('<svg');
    }
    for (const variant of ALL_BANNER_VARIANTS) {
      expect(
        renderToStaticMarkup(<PageBannerIllustration variant={variant} />)
      ).toContain('<svg');
    }
    for (const motif of ALL_BACKDROP_MOTIFS) {
      expect(renderToStaticMarkup(<CardBackdrop motif={motif} />)).toContain(
        '<svg'
      );
    }
    for (const variant of ALL_ONBOARDING_VARIANTS) {
      expect(
        renderToStaticMarkup(<OnboardingIllustration variant={variant} />)
      ).toContain('<svg');
    }
    for (const kind of ['apartment', 'penthouse', 'villa', 'plot']) {
      expect(
        renderToStaticMarkup(<PropertyPlaceholder propertyType={kind} />)
      ).toContain('<svg');
    }
    for (const variant of ALL_SPOT_VARIANTS) {
      expect(
        renderToStaticMarkup(<SpotIllustration variant={variant} />)
      ).toContain('<svg');
    }
    expect(renderToStaticMarkup(<ContactAvatarFallback />)).toContain('<svg');
  });
});
