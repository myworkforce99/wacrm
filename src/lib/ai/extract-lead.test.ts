import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as contextMod from './context';
import * as generateMod from './generate';
import * as usageMod from './usage';
import {
  extractAndApplyLeadProfile,
  parseExtractedLeadJson,
} from './extract-lead';

describe('parseExtractedLeadJson', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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

  it('wraps transcript ending in an assistant turn into a single user turn', async () => {
    vi.spyOn(contextMod, 'buildConversationContext').mockResolvedValue([
      { role: 'user', content: 'Looking for 3BHK in Powai around 1.2 Cr' },
      { role: 'assistant', content: 'Confirmed! Saturday 11am visit booked.' },
    ]);
    const genSpy = vi.spyOn(generateMod, 'generateReply').mockResolvedValue({
      text: JSON.stringify({
        budget_min: 12000000,
        budget_max: null,
        configuration_preference: ['3BHK'],
        location_preference: 'Powai',
        property_type: 'Apartment',
        possession_preference: null,
        intent: 'Self Use',
        summary_bullets: ['Interested in 3BHK in Powai near 1.2 Cr'],
      }),
      handoff: false,
      usage: { promptTokens: 100, completionTokens: 40, totalTokens: 140 },
    });
    vi.spyOn(usageMod, 'logAiUsage').mockResolvedValue(undefined);

    const mockDb = {
      from(table: string) {
        if (table === 'lead_details') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
            upsert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({ data: payload, error: null }),
              }),
            }),
          };
        }
        return {
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              maybeSingle: async () => ({
                data: { id: 'note-1', ...payload },
                error: null,
              }),
            }),
          }),
        };
      },
    } as unknown as SupabaseClient;

    const result = await extractAndApplyLeadProfile({
      db: mockDb,
      adminDb: mockDb,
      accountId: 'acc-1',
      userId: 'usr-1',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      config: {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'test-key',
        systemPrompt: null,
        isActive: true,
        autoReplyEnabled: false,
        autoReplyMaxPerConversation: 5,
        handoffAgentId: null,
        embeddingsApiKey: null,
      },
    });

    expect(genSpy).toHaveBeenCalledTimes(1);
    const callArgs = genSpy.mock.calls[0][0];
    expect(callArgs.messages).toHaveLength(1);
    expect(callArgs.messages[0].role).toBe('user');
    expect(callArgs.messages[0].content).toContain(
      'Agent: Confirmed! Saturday 11am visit booked.'
    );
    expect(result.extracted.location_preference).toBe('Powai');
    expect(result.note?.note_text).toContain('AI Chat Summary:');
  });
});
