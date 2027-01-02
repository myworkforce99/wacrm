import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeKey } from '@/lib/contacts/dedupe';

export interface AudienceEstimateConfig {
  type: string;
  tagIds?: string[];
  customField?: {
    fieldId: string;
    operator: 'is' | 'is_not' | 'contains';
    value: string;
  };
  csvContacts?: { phone: string; name?: string }[];
  excludeTagIds?: string[];
  leadSegment?: {
    filters: {
      field: string;
      operator: 'contains' | 'equals' | 'gte';
      value: string;
    }[];
  };
}

/**
 * Shared client-side reach estimator used by both Step 2 and Step 4 of the
 * broadcast wizard so the audience estimate and pre-send confirmation count
 * stay 100% consistent and match `useBroadcastSending.resolveAudience`.
 */
export async function estimateBroadcastReach(
  supabase: SupabaseClient,
  audience: AudienceEstimateConfig
): Promise<number | null> {
  let baseIds: Set<string> | null = null;

  if (audience.type === 'all') {
    baseIds = null;
  } else if (
    audience.type === 'tags' &&
    audience.tagIds &&
    audience.tagIds.length > 0
  ) {
    const { data } = await supabase
      .from('contact_tags')
      .select('contact_id')
      .in('tag_id', audience.tagIds);
    baseIds = new Set((data ?? []).map((r) => r.contact_id as string));
  } else if (
    audience.type === 'custom_field' &&
    audience.customField?.fieldId &&
    audience.customField.value
  ) {
    const { fieldId, operator, value } = audience.customField;
    let q = supabase
      .from('contact_custom_values')
      .select('contact_id')
      .eq('custom_field_id', fieldId);
    if (operator === 'is') q = q.eq('value', value);
    else if (operator === 'is_not') q = q.neq('value', value);
    else q = q.ilike('value', `%${value}%`);
    const { data } = await q;
    baseIds = new Set((data ?? []).map((r) => r.contact_id as string));
  } else if (
    audience.type === 'lead_segment' &&
    audience.leadSegment?.filters &&
    audience.leadSegment.filters.length > 0
  ) {
    let q = supabase.from('lead_details').select('contact_id');
    for (const f of audience.leadSegment.filters) {
      if (!f.field || !f.value.trim()) continue;
      if (f.field === 'configuration_preference') {
        q = q.contains(f.field, [f.value]);
      } else if (f.operator === 'equals') {
        q = q.eq(f.field, f.value);
      } else if (f.operator === 'contains') {
        q = q.ilike(f.field, `%${f.value}%`);
      } else if (f.operator === 'gte') {
        q = q.gte(f.field, f.value);
      }
    }
    const { data } = await q;
    baseIds = new Set((data ?? []).map((r) => r.contact_id as string));
  } else if (
    audience.type === 'csv' &&
    audience.csvContacts &&
    audience.csvContacts.length > 0
  ) {
    const excludeTagIds = audience.excludeTagIds ?? [];
    if (excludeTagIds.length === 0) {
      return audience.csvContacts.length;
    }

    const normalizedCsv = audience.csvContacts
      .map((c) => normalizeKey(c.phone))
      .filter(Boolean);
    if (normalizedCsv.length === 0) return audience.csvContacts.length;

    const [{ data: existingContacts }, { data: excludeRows }] =
      await Promise.all([
        supabase
          .from('contacts')
          .select('id, phone_normalized')
          .in('phone_normalized', normalizedCsv),
        supabase
          .from('contact_tags')
          .select('contact_id')
          .in('tag_id', excludeTagIds),
      ]);

    const excludedIds = new Set(
      (excludeRows ?? []).map((r) => r.contact_id as string)
    );
    const excludedPhones = new Set<string>();
    for (const c of existingContacts ?? []) {
      if (excludedIds.has(c.id as string) && c.phone_normalized) {
        excludedPhones.add(c.phone_normalized as string);
      }
    }
    return audience.csvContacts.filter((c) => {
      const key = normalizeKey(c.phone);
      return !key || !excludedPhones.has(key);
    }).length;
  } else {
    return null;
  }

  let excludeSet: Set<string> | null = null;
  if (audience.excludeTagIds && audience.excludeTagIds.length > 0) {
    const { data: excludeRows } = await supabase
      .from('contact_tags')
      .select('contact_id')
      .in('tag_id', audience.excludeTagIds);
    excludeSet = new Set(
      (excludeRows ?? []).map((r) => r.contact_id as string)
    );
  }

  if (baseIds) {
    return [...baseIds].filter((id) => !excludeSet?.has(id)).length;
  }

  const { count } = await supabase
    .from('contacts')
    .select('*', { count: 'exact', head: true });
  const total = count ?? 0;
  return excludeSet ? Math.max(0, total - excludeSet.size) : total;
}
