import { describe, expect, it } from 'vitest';
import {
  combineDialAndLocal,
  CUSTOM_DIAL_CODE,
  splitPhonePrefix,
} from './phone-input';

describe('phone-input helpers', () => {
  it('splits Indian +91 numbers cleanly', () => {
    expect(splitPhonePrefix('+919876543210')).toEqual({
      dialCode: '+91',
      localNumber: '9876543210',
    });
  });

  it('splits longer prefixes like +971 before shorter prefixes', () => {
    expect(splitPhonePrefix('+971501234567')).toEqual({
      dialCode: '+971',
      localNumber: '501234567',
    });
  });

  it('falls back to custom mode for uncommon country codes', () => {
    expect(splitPhonePrefix('+37063949836')).toEqual({
      dialCode: CUSTOM_DIAL_CODE,
      localNumber: '+37063949836',
    });
  });

  it('combines default +91 with 10-digit Indian mobile and strips leading 0', () => {
    expect(combineDialAndLocal('+91', '98765 43210')).toBe('+919876543210');
    expect(combineDialAndLocal('+91', '09876543210')).toBe('+919876543210');
  });

  it('avoids double-prefixing if user pastes full + number', () => {
    expect(combineDialAndLocal('+91', '+447974904959')).toBe('+447974904959');
  });
});
