import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { retrieveMatchingInventory } from './inventory';

function makeDb(
  properties: unknown[],
  leadDetails: unknown = null
): SupabaseClient {
  return {
    from: vi.fn((table: string) => {
      if (table === 'properties') {
        const chain = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: properties, error: null }),
        };
        return chain;
      }
      if (table === 'lead_details') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: leadDetails, error: null }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  } as unknown as SupabaseClient;
}

describe('retrieveMatchingInventory', () => {
  it('ranks matching BHK, location, and budget listings first with INR & RERA', async () => {
    const db = makeDb([
      {
        id: 'p1',
        title: 'Metro Studio',
        location: 'Hinjewadi',
        price: 4500000,
        configuration: '1BHK',
        property_type: 'Apartment',
        rera_id: null,
        possession_status: 'under_construction',
      },
      {
        id: 'p2',
        title: 'Skyline Residency',
        location: 'Baner, Pune',
        price: 13500000,
        configuration: '3BHK',
        property_type: 'Apartment',
        rera_id: 'P52100012345',
        possession_status: 'ready_to_move',
      },
    ]);

    const items = await retrieveMatchingInventory(
      db,
      'acc-1',
      'Looking for 3BHK in Baner under 1.5 Cr',
      'contact-1',
      5
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toContain('Skyline Residency');
    expect(items[0]).toContain('RERA: P52100012345');
    expect(items[0]).toContain('₹');
  });

  it('returns empty array gracefully when DB mock does not stub properties', async () => {
    const brokenDb = {
      from: vi.fn(() => undefined),
    } as unknown as SupabaseClient;
    await expect(
      retrieveMatchingInventory(brokenDb, 'acc-1', 'any property')
    ).resolves.toEqual([]);
  });
});
