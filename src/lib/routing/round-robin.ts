import type { SupabaseClient } from '@supabase/supabase-js';

interface LeadRoutingRule {
  condition_type: string;
  condition_value: string;
  action_type: string;
  action_value: string;
}

interface LeadDetailsRow {
  source?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  location_preference?: string | null;
  configuration_preference?: string | null;
}

/**
 * Pick an agent user_id for conversation assignment using active lead routing
 * rules first (when `contactId` is known) and falling back to least-loaded
 * round-robin across available `agent` profiles in the workspace.
 */
export async function resolveRoundRobinAgent(
  db: SupabaseClient,
  args: { accountId: string; contactId?: string | null }
): Promise<string | undefined> {
  const { accountId, contactId } = args;

  if (contactId) {
    const { data: contactData } = await db
      .from('contacts')
      .select('*, lead_details(*)')
      .eq('id', contactId)
      .maybeSingle();

    if (contactData) {
      const { data: rules } = await db
        .from('lead_routing_rules')
        .select('*')
        .eq('account_id', accountId)
        .eq('is_active', true)
        .order('priority', { ascending: true });

      if (rules && rules.length > 0) {
        const rawDetails = (
          contactData as { lead_details?: LeadDetailsRow | LeadDetailsRow[] }
        ).lead_details;
        const leadDetails = Array.isArray(rawDetails)
          ? rawDetails[0]
          : rawDetails;

        for (const rule of rules as LeadRoutingRule[]) {
          let matched = false;
          const val = rule.condition_value;
          switch (rule.condition_type) {
            case 'source':
              matched = leadDetails?.source === val;
              break;
            case 'budget_gte':
              matched =
                (leadDetails?.budget_min != null &&
                  leadDetails.budget_min >= Number(val)) ||
                (leadDetails?.budget_max != null &&
                  leadDetails.budget_max >= Number(val));
              break;
            case 'budget_lte':
              matched =
                (leadDetails?.budget_max != null &&
                  leadDetails.budget_max <= Number(val)) ||
                (leadDetails?.budget_min != null &&
                  leadDetails.budget_min <= Number(val));
              break;
            case 'location_contains':
              matched =
                leadDetails?.location_preference != null &&
                leadDetails.location_preference
                  .toLowerCase()
                  .includes(val.toLowerCase());
              break;
            case 'configuration':
              matched =
                leadDetails?.configuration_preference?.includes(val) ?? false;
              break;
          }
          if (matched) {
            if (rule.action_type === 'assign_to_agent') {
              return rule.action_value;
            }
            if (rule.action_type === 'assign_to_role') {
              const roleAgent = await pickLeastLoadedByRole(
                db,
                accountId,
                rule.action_value
              );
              if (roleAgent) return roleAgent;
            }
          }
        }
      }
    }
  }

  return pickLeastLoadedByRole(db, accountId, 'agent');
}

async function pickLeastLoadedByRole(
  db: SupabaseClient,
  accountId: string,
  role: string
): Promise<string | undefined> {
  const { data: profiles } = await db
    .from('profiles')
    .select('user_id')
    .eq('account_id', accountId)
    .eq('account_role', role)
    .eq('is_available', true);

  if (!profiles || profiles.length === 0) return undefined;

  const counts = await Promise.all(
    profiles.map(async (p: { user_id: string }) => {
      const { count } = await db
        .from('conversations')
        .select('*', { count: 'exact', head: true })
        .eq('assigned_agent_id', p.user_id)
        .eq('status', 'open');
      return { userId: p.user_id, count: count ?? 0 };
    })
  );

  counts.sort((a, b) => a.count - b.count);
  return counts[0]?.userId;
}
