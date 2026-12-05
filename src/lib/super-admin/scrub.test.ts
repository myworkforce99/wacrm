import { describe, expect, it } from 'vitest';
import { scrubSecrets, utcDayKeys, utcDaysAgoStart } from './scrub';

describe('super-admin scrub & UTC date helpers', () => {
  it('redacts sensitive keys recursively without mutating non-sensitive fields', () => {
    const input = {
      tenant: {
        id: 'acc-1',
        name: 'Skyline Realty',
        stripe_customer_id: 'cus_123',
        settings: {
          brokerage_pct: 2,
          webhook_secret: 'whsec_super_secret',
        },
      },
      api_keys: [{ key_prefix: 'wacrm_live_abc', key_hash: 'deadbeef' }],
      whatsapp: {
        phone_number_id: '100200300',
        access_token: 'EAAG_raw_token',
        pin_enc: 'enc_pin',
        verify_token: 'vt_123',
      },
    };

    const scrubbed = scrubSecrets(input);
    expect(scrubbed.tenant.name).toBe('Skyline Realty');
    expect(scrubbed.tenant.stripe_customer_id).toBe('cus_123');
    expect(scrubbed.tenant.settings.brokerage_pct).toBe(2);
    expect(scrubbed.tenant.settings.webhook_secret).toBe('[REDACTED]');
    expect(scrubbed.api_keys[0].key_prefix).toBe('wacrm_live_abc');
    expect(scrubbed.api_keys[0].key_hash).toBe('[REDACTED]');
    expect(scrubbed.whatsapp.phone_number_id).toBe('100200300');
    expect(scrubbed.whatsapp.access_token).toBe('[REDACTED]');
    expect(scrubbed.whatsapp.pin_enc).toBe('[REDACTED]');
    expect(scrubbed.whatsapp.verify_token).toBe('[REDACTED]');
  });

  it('produces inclusive UTC day keys ending on reference date', () => {
    const ref = new Date('2026-12-06T18:30:00Z');
    const keys = utcDayKeys(3, ref);
    expect(keys).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
    expect(utcDaysAgoStart(3, ref).toISOString()).toBe(
      '2026-12-04T00:00:00.000Z'
    );
  });
});
