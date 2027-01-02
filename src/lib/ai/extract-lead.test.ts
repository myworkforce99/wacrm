import { describe, expect, it } from 'vitest';
import { parseExtractedLeadJson } from './extract-lead';

describe('parseExtractedLeadJson', () => {
  it('parses fenced JSON and filters invalid configurations/property_type', () => {
    const raw = `\`\`\`json
    {
      "budget_min": 9000000,
      "budget_max": 15000000,
      "configuration_preference": ["3BHK", "InvalidBHK", "Villa"],
      "location_preference": "Whitefield",
      "property_type": "Apartment",
      "possession_preference": "ready_to_move_only",
      "intent": "Self Use",
      "summary_bullets": ["Needs 3BHK in Whitefield", "Budget up to 1.5 Cr"]
    }
    \`\`\``;

    const out = parseExtractedLeadJson(raw);
    expect(out.budget_min).toBe(9000000);
    expect(out.budget_max).toBe(15000000);
    expect(out.configuration_preference).toEqual(['3BHK', 'Villa']);
    expect(out.property_type).toBe('Apartment');
    expect(out.summary_bullets).toHaveLength(2);
  });

  it('nullifies unrecognized property_type safely', () => {
    const out = parseExtractedLeadJson(
      JSON.stringify({
        property_type: 'Spaceship',
        configuration_preference: [],
        summary_bullets: [],
      })
    );
    expect(out.property_type).toBeNull();
    expect(out.configuration_preference).toBeNull();
  });
});
