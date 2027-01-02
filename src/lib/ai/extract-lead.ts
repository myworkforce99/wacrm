import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PROPERTY_CONFIGURATIONS,
  BUYER_INTENTS,
  normalizeBuyerIntent,
} from '@/lib/constants/real-estate';
import { PropertyTypeEnum } from '@/lib/schemas/property';
import { buildConversationContext } from './context';
import { generateReply } from './generate';
import { logAiUsage } from './usage';
import { AiError, type AiConfig } from './types';

export const ExtractedLeadSchema = z.object({
  budget_min: z.number().nonnegative().nullable().optional(),
  budget_max: z.number().nonnegative().nullable().optional(),
  configuration_preference: z.array(z.string()).nullable().optional(),
  location_preference: z.string().trim().max(150).nullable().optional(),
  property_type: z.string().trim().max(60).nullable().optional(),
  possession_preference: z
    .enum(['ready_to_move_only', 'under_construction_ok', 'any'])
    .nullable()
    .optional(),
  intent: z.string().trim().max(60).nullable().optional(),
  summary_bullets: z.array(z.string().trim().min(1)).max(5).default([]),
});

export type ExtractedLeadResult = z.infer<typeof ExtractedLeadSchema>;

const VALID_CONFIGS = new Set<string>(PROPERTY_CONFIGURATIONS);
const VALID_PROP_TYPES = new Set<string>(PropertyTypeEnum.options);

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export function parseExtractedLeadJson(raw: string): ExtractedLeadResult {
  const cleaned = stripJsonFences(raw);
  const parsedJson = JSON.parse(cleaned) as unknown;
  const validated = ExtractedLeadSchema.parse(parsedJson);

  const normalizedConfigs = (validated.configuration_preference ?? [])
    .map((c) => c.trim())
    .filter((c) => VALID_CONFIGS.has(c));

  const normalizedPropType =
    validated.property_type && VALID_PROP_TYPES.has(validated.property_type)
      ? validated.property_type
      : null;

  const normalizedIntent = normalizeBuyerIntent(validated.intent);

  return {
    ...validated,
    configuration_preference:
      normalizedConfigs.length > 0 ? normalizedConfigs : null,
    property_type: normalizedPropType,
    intent: normalizedIntent,
  };
}

/**
 * Use the workspace AI provider to extract structured real estate
 * qualification fields (`lead_details`) and a concise bullet summary note
 * from recent WhatsApp messages (including transcribed voice notes).
 */
export async function extractAndApplyLeadProfile(args: {
  db: SupabaseClient;
  adminDb: SupabaseClient;
  accountId: string;
  userId: string;
  contactId: string;
  conversationId: string;
  config: AiConfig;
}): Promise<{
  extracted: ExtractedLeadResult;
  leadDetails: Record<string, unknown>;
  note: Record<string, unknown> | null;
}> {
  const { db, adminDb, accountId, userId, contactId, conversationId, config } =
    args;

  const messages = await buildConversationContext(db, conversationId, 30);
  if (messages.length === 0) {
    throw new AiError('No conversation messages available to analyze.', {
      code: 'no_messages',
      status: 400,
    });
  }

  const systemPrompt = [
    'You are a structured real estate CRM data extractor.',
    'Analyze the WhatsApp chat history and output ONLY a valid JSON object (no markdown, no explanation) with these exact keys:',
    '- "budget_min": integer in INR (e.g. 8500000 for 85L, 15000000 for 1.5Cr) or null',
    '- "budget_max": integer in INR or null',
    `- "configuration_preference": array containing only values from ${JSON.stringify([...PROPERTY_CONFIGURATIONS])}, or null`,
    '- "location_preference": concise locality/city string or null',
    `- "property_type": one of ${JSON.stringify([...PropertyTypeEnum.options])}, or null`,
    '- "possession_preference": "ready_to_move_only" | "under_construction_ok" | "any" | null',
    `- "intent": ${BUYER_INTENTS.map((i) => `"${i}"`).join(' | ')} | null`,
    '- "summary_bullets": array of 1 to 4 short factual bullet points summarizing the buyer requirement, timeline, and objections.',
    'Never guess values not mentioned in the conversation. Use null when unknown.',
  ].join('\n');

  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'Buyer' : 'Agent'}: ${m.content}`)
    .join('\n');

  const { text, usage } = await generateReply({
    config,
    systemPrompt,
    messages: [
      {
        role: 'user',
        content: `Extract structured buyer requirements and summary bullets from this WhatsApp conversation:\n\n${transcript}`,
      },
    ],
  });

  void logAiUsage(adminDb, {
    accountId,
    conversationId,
    mode: 'lead_extract',
    provider: config.provider,
    model: config.model,
    usage,
  });

  let extracted: ExtractedLeadResult;
  try {
    extracted = parseExtractedLeadJson(text);
  } catch {
    throw new AiError('AI returned an invalid qualification summary format.', {
      code: 'invalid_extraction',
      status: 502,
    });
  }

  const { data: existingLead } = await db
    .from('lead_details')
    .select('*')
    .eq('contact_id', contactId)
    .maybeSingle();

  const existing = (existingLead as Record<string, unknown> | null) ?? {};
  const upsertPayload: Record<string, unknown> = {
    account_id: accountId,
    contact_id: contactId,
    budget_min: extracted.budget_min ?? existing.budget_min ?? null,
    budget_max: extracted.budget_max ?? existing.budget_max ?? null,
    configuration_preference:
      extracted.configuration_preference ??
      existing.configuration_preference ??
      null,
    location_preference:
      extracted.location_preference ?? existing.location_preference ?? null,
    property_type: extracted.property_type ?? existing.property_type ?? null,
    possession_preference:
      extracted.possession_preference ?? existing.possession_preference ?? null,
    intent: extracted.intent ?? existing.intent ?? null,
    updated_at: new Date().toISOString(),
  };

  const { data: savedLead, error: upsertErr } = await db
    .from('lead_details')
    .upsert(upsertPayload, { onConflict: 'contact_id' })
    .select('*')
    .single();

  if (upsertErr) {
    throw new AiError(
      `Failed to save lead requirements: ${upsertErr.message}`,
      {
        code: 'db_error',
        status: 500,
      }
    );
  }

  let savedNote: Record<string, unknown> | null = null;
  if (extracted.summary_bullets.length > 0) {
    const noteText = `AI Chat Summary:\n${extracted.summary_bullets
      .map((b) => `• ${b}`)
      .join('\n')}`;
    const { data: noteRow } = await db
      .from('contact_notes')
      .insert({
        contact_id: contactId,
        account_id: accountId,
        user_id: userId,
        note_text: noteText,
      })
      .select('*')
      .maybeSingle();
    if (noteRow) savedNote = noteRow as Record<string, unknown>;
  }

  return {
    extracted,
    leadDetails: savedLead as Record<string, unknown>,
    note: savedNote,
  };
}
