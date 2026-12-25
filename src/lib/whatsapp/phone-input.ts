import type { CountryCode } from 'libphonenumber-js/min';

export interface CountryDialOption {
  code: string;
  country: CountryCode;
  label: string;
  flag: string;
  sample: string;
}

export const COMMON_COUNTRY_DIALS: readonly CountryDialOption[] = [
  {
    code: '+91',
    country: 'IN',
    label: 'India (+91)',
    flag: '🇮🇳',
    sample: '98765 43210',
  },
  {
    code: '+971',
    country: 'AE',
    label: 'UAE (+971)',
    flag: '🇦🇪',
    sample: '50 123 4567',
  },
  {
    code: '+1',
    country: 'US',
    label: 'US / CA (+1)',
    flag: '🇺🇸',
    sample: '415 555 0123',
  },
  {
    code: '+44',
    country: 'GB',
    label: 'UK (+44)',
    flag: '🇬🇧',
    sample: '7700 900123',
  },
  {
    code: '+65',
    country: 'SG',
    label: 'Singapore (+65)',
    flag: '🇸🇬',
    sample: '8123 4567',
  },
] as const;

export const CUSTOM_DIAL_CODE = 'custom';

/**
 * Splits a stored or pasted phone number into a matching preset country dial code
 * (sorted longest prefix first so +971 matches before +9/+1) and the local remainder.
 */
export function splitPhonePrefix(
  raw: string | null | undefined,
  defaultDialCode = '+91'
): { dialCode: string; localNumber: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { dialCode: defaultDialCode, localNumber: '' };
  }

  const compact = trimmed.replace(/[\s().-]/g, '');
  if (compact.startsWith('+')) {
    const sorted = [...COMMON_COUNTRY_DIALS].sort(
      (a, b) => b.code.length - a.code.length
    );
    for (const opt of sorted) {
      if (compact.startsWith(opt.code)) {
        return {
          dialCode: opt.code,
          localNumber: compact.slice(opt.code.length),
        };
      }
    }
    return { dialCode: CUSTOM_DIAL_CODE, localNumber: trimmed };
  }

  return { dialCode: defaultDialCode, localNumber: trimmed };
}

/**
 * Combines a chosen dial code and user-typed local number without double-prefixing
 * when a user pastes an international number starting with `+`.
 */
export function combineDialAndLocal(
  dialCode: string,
  localInput: string
): string {
  const trimmed = localInput.trim();
  if (!trimmed) return '';
  if (dialCode === CUSTOM_DIAL_CODE || trimmed.startsWith('+')) {
    return trimmed;
  }
  const strippedLeadingZero = trimmed.replace(/^0+/, '');
  const digitsOrChars = strippedLeadingZero.replace(/[\s().-]/g, '');
  if (!digitsOrChars) return '';
  return `${dialCode}${digitsOrChars}`;
}
