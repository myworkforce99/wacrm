import { describe, expect, it } from 'vitest';
import { formatPropertyShareMessage } from './format-share-message';
import type { Property } from '@/types';

describe('formatPropertyShareMessage', () => {
  it('formats a full property listing into a WhatsApp brochure message', () => {
    const property: Property = {
      id: 'prop-1',
      account_id: 'acc-1',
      title: 'Prestige Lakeside Habitat 3BHK',
      project_name: 'Prestige Lakeside Habitat',
      builder_name: 'Prestige Group',
      location: 'Whitefield, Bangalore',
      price: 12500000,
      configuration: '3BHK',
      bedrooms: 3,
      carpet_area: 1850,
      facing: 'East',
      possession_status: 'under_construction',
      rera_id: 'PRM/KA/RERA/1251/446/PR/210928/004316',
      tags: ['Swimming Pool', 'Clubhouse'],
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const msg = formatPropertyShareMessage(property);
    expect(msg).toContain('*Prestige Lakeside Habitat 3BHK*');
    expect(msg).toContain('Prestige Lakeside Habitat by Prestige Group');
    expect(msg).toContain('Whitefield, Bangalore');
    expect(msg).toContain('₹1.25 Cr');
    expect(msg).toContain('3BHK • 1850 sq ft • East Facing');
    expect(msg).toContain('Under Construction');
    expect(msg).toContain('PRM/KA/RERA/1251/446/PR/210928/004316');
    expect(msg).toContain('Swimming Pool, Clubhouse');
  });

  it('handles minimal property fields cleanly', () => {
    const property: Property = {
      id: 'prop-2',
      account_id: 'acc-1',
      title: 'Green Valley Plot',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const msg = formatPropertyShareMessage(property);
    expect(msg).toContain('*Green Valley Plot*');
    expect(msg).not.toContain('undefined');
  });
});
