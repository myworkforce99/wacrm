import { describe, expect, it } from 'vitest';
import {
  getNotificationHref,
  getNotificationIconKind,
} from './get-notification-href';

describe('getNotificationHref', () => {
  it('prefers validated internal action_url over other fields', () => {
    expect(
      getNotificationHref({
        action_url: '/site-visits?outcome=v-1',
        conversation_id: 'conv-1',
        contact_id: 'c-1',
      })
    ).toBe('/site-visits?outcome=v-1');

    // Rejects open-redirect external or protocol-relative action_url
    expect(
      getNotificationHref({
        action_url: 'https://evil.example.com',
        contact_id: 'c-1',
      })
    ).toBe('/contacts?contactId=c-1');
    expect(
      getNotificationHref({
        action_url: '//evil.example.com',
        conversation_id: 'conv-9',
      })
    ).toBe('/inbox?c=conv-9');
  });

  it('deep-links visit_outcome to ?outcome=<site_visit_id>, weekly_report to /dashboard, conversation to /inbox, contact to /contacts', () => {
    expect(
      getNotificationHref({ type: 'visit_outcome', site_visit_id: 'visit-42' })
    ).toBe('/site-visits?outcome=visit-42');
    expect(getNotificationHref({ type: 'visit_outcome' })).toBe('/site-visits');
    expect(getNotificationHref({ type: 'weekly_report' })).toBe('/dashboard');
    expect(
      getNotificationHref({ conversation_id: 'conv-1', contact_id: 'c-1' })
    ).toBe('/inbox?c=conv-1');
    expect(getNotificationHref({ contact_id: 'c-1' })).toBe(
      '/contacts?contactId=c-1'
    );
  });

  it('falls back safely using notification keywords or /notifications', () => {
    expect(
      getNotificationHref({ title: 'Site visit pending confirmation' })
    ).toBe('/site-visits');
    expect(getNotificationHref({ title: 'Pipeline deal update' })).toBe(
      '/pipelines'
    );
    expect(getNotificationHref({ title: 'System update' })).toBe(
      '/notifications'
    );
  });

  it('maps notification types and keywords to semantic icon kinds', () => {
    expect(getNotificationIconKind({ type: 'cp_lead_registered' })).toBe(
      'lead'
    );
    expect(getNotificationIconKind({ type: 'visit_outcome' })).toBe('visit');
    expect(getNotificationIconKind({ type: 'property_viewed' })).toBe(
      'property'
    );
    expect(getNotificationIconKind({ type: 're_engage_due' })).toBe('deal');
    expect(
      getNotificationIconKind({ title: 'OAuth token expired alert' })
    ).toBe('alert');
  });
});
