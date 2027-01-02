import { describe, expect, it } from 'vitest';
import { isNetworkError, isNetworkErrorMessage } from './use-online-status';

describe('use-online-status helpers', () => {
  it('detects browser and Node offline/DNS error messages', () => {
    expect(
      isNetworkErrorMessage(
        'TypeError: Failed to fetch (eielslitcyiknuupzwcf.supabase.co)'
      )
    ).toBe(true);
    expect(isNetworkErrorMessage('getaddrinfo EAI_AGAIN example.co')).toBe(
      true
    );
    expect(isNetworkErrorMessage('PGRST200: relation not found')).toBe(false);
    expect(isNetworkErrorMessage(null)).toBe(false);
  });

  it('checks error objects with message or details fields', () => {
    expect(
      isNetworkError({
        message: 'unexpected',
        details: 'TypeError: Failed to fetch',
      })
    ).toBe(true);
    expect(isNetworkError(new Error('permission denied for table'))).toBe(
      false
    );
  });
});
