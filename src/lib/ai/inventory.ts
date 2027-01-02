import type { SupabaseClient } from '@supabase/supabase-js';
import { formatINR } from '@/lib/currency';
import { parseBudget } from '@/lib/contacts/parse-budget';
import { formatConfiguration } from '@/lib/properties/format-configuration';
import type { LeadDetail, Property } from '@/types';

const CONFIG_TOKENS = [
  '1bhk',
  '2bhk',
  '3bhk',
  '4bhk',
  '5bhk',
  'studio',
  'villa',
  'plot',
  'commercial',
  'penthouse',
];

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Retrieve up to `limit` available properties from `properties` that best
 * match the customer's query (and optional `lead_details` profile), formatted
 * as concise reference lines for AI draft / auto-reply system prompts.
 *
 * Best-effort: swallows DB errors (including test mocks without `properties`)
 * and returns `[]` so it never breaks the AI reply path.
 */
export async function retrieveMatchingInventory(
  db: SupabaseClient,
  accountId: string,
  queryText: string,
  contactId?: string | null,
  limit = 5
): Promise<string[]> {
  if (!accountId || limit <= 0) return [];

  try {
    const [propsRes, leadRes] = await Promise.all([
      db
        .from('properties')
        .select(
          'id, title, project_name, location, price, property_type, bedrooms, configuration, rera_id, possession_status, carpet_area, listing_status, units_available'
        )
        .eq('account_id', accountId)
        .or('listing_status.eq.available,listing_status.is.null')
        .order('created_at', { ascending: false })
        .limit(50),
      contactId
        ? db
            .from('lead_details')
            .select(
              'budget_min, budget_max, location_preference, property_type, configuration_preference'
            )
            .eq('contact_id', contactId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (propsRes?.error || !Array.isArray(propsRes?.data)) return [];
    const properties = propsRes.data as Property[];
    if (properties.length === 0) return [];

    const lead = (leadRes?.data as Partial<LeadDetail> | null) ?? null;
    const queryLower = queryText.toLowerCase();
    const queryTokens = extractTokens(queryLower);
    const detectedConfigs = CONFIG_TOKENS.filter(
      (c) =>
        queryLower.includes(c) || queryLower.replace(/\s+/g, '').includes(c)
    );
    const parsedQueryBudget = parseBudget(queryText);
    const targetBudgetMax = parsedQueryBudget ?? lead?.budget_max ?? null;

    const scored = properties.map((p) => {
      let score = 0;
      const formattedConfig = formatConfiguration(p.configuration, p.bedrooms);
      const haystack = [
        p.title,
        p.project_name,
        p.location,
        p.property_type,
        p.configuration,
        formattedConfig,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      for (const token of queryTokens) {
        if (haystack.includes(token)) score += 2;
      }

      const normCfg = (formattedConfig || p.configuration || '')
        .toLowerCase()
        .replace(/\s+/g, '');
      for (const cfg of detectedConfigs) {
        if (normCfg.includes(cfg) || haystack.includes(cfg)) score += 4;
      }

      if (
        lead?.location_preference &&
        (p.location || '')
          .toLowerCase()
          .includes(lead.location_preference.toLowerCase())
      ) {
        score += 3;
      }

      if (
        lead?.configuration_preference &&
        p.configuration &&
        lead.configuration_preference.includes(p.configuration)
      ) {
        score += 3;
      }

      if (
        lead?.property_type &&
        p.property_type &&
        p.property_type === lead.property_type
      ) {
        score += 2;
      }

      if (targetBudgetMax && p.price && p.price > 0) {
        if (p.price <= targetBudgetMax * 1.15) {
          score += 3;
        } else if (p.price > targetBudgetMax * 1.5) {
          score -= 2;
        }
      }

      return { property: p, score };
    });

    scored.sort((a, b) => b.score - a.score);

    return scored.slice(0, limit).map(({ property: p }) => {
      const parts: string[] = [p.title];
      const cfg = formatConfiguration(p.configuration, p.bedrooms);
      if (cfg) parts.push(cfg);
      if (p.property_type) parts.push(p.property_type);
      if (p.location) parts.push(p.location);
      if (typeof p.price === 'number' && p.price > 0) {
        parts.push(formatINR(p.price));
      }
      if (p.carpet_area) parts.push(`${p.carpet_area} sq ft`);
      if (p.possession_status) {
        parts.push(p.possession_status.replace(/_/g, ' '));
      }
      parts.push(p.rera_id ? `RERA: ${p.rera_id}` : 'RERA: Pending');
      return parts.join(' | ');
    });
  } catch {
    return [];
  }
}
