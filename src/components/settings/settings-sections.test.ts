import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  canEditSettings,
  canManageBilling,
} from '@/lib/auth/roles';
import {
  RAIL_GROUPS,
  SECTION_META,
  SETTINGS_SECTIONS,
} from './settings-sections';

describe('settings section role scoping', () => {
  it('marks billing as ownerOnly so admins cannot access billing management', () => {
    expect(SECTION_META.billing.ownerOnly).toBe(true);
    expect(SECTION_META.billing.adminOnly).toBe(true);
  });

  it('exposes every group section in SECTION_META', () => {
    const validGroups = new Set(RAIL_GROUPS.map((g) => g.group));
    for (const id of SETTINGS_SECTIONS) {
      expect(SECTION_META[id]).toBeDefined();
      expect(validGroups.has(SECTION_META[id].group)).toBe(true);
    }
  });

  it('restricts billing management strictly to owner role', () => {
    expect(canManageBilling('owner')).toBe(true);
    for (const role of ACCOUNT_ROLES.filter((r) => r !== 'owner')) {
      expect(canManageBilling(role)).toBe(false);
    }
  });

  it('allows both owner and admin into general admin settings', () => {
    expect(canEditSettings('owner')).toBe(true);
    expect(canEditSettings('admin')).toBe(true);
    expect(canEditSettings('agent')).toBe(false);
    expect(canEditSettings('viewer')).toBe(false);
  });
});
