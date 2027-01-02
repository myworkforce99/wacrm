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
  configuration_preference?: string[] | string | null;
}

function normalizeSourceToken(source: string): string {
  return source
    .trim()
    .toLowerCase()
    .replace(/[\s._-]+/g, '');
}

/**
 * Pick an agent user_id for conversation assignment using active lead routing
 * rules first (highest priority first, matching RoutingSettings UI), falling
 * back to least-loaded round-robin across available `agent` profiles in the
 * workspace.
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
        .order('priority', { ascending: false });

      if (rules && rules.length > 0) {
        const { data: workspaceProfiles } = await db
          .from('profiles')
          .select('user_id, is_available, account_role')
          .eq('account_id', accountId);

        const profileMap = new Map<
          string,
          { is_available?: boolean | null; account_role?: string | null }
        >();
        for (const prof of workspaceProfiles ?? []) {
          if (prof.user_id) {
            profileMap.set(prof.user_id as string, {
              is_available: prof.is_available as boolean | null | undefined,
              account_role: prof.account_role as string | null | undefined,
            });
          }
        }

        const rawDetails = (
          contactData as { lead_details?: LeadDetailsRow | LeadDetailsRow[] }
        ).lead_details;
        const leadDetails = Array.isArray(rawDetails)
          ? rawDetails[0]
          : rawDetails;

        for (const rule of rules as LeadRoutingRule[]) {
          let matched = false;
          const val = rule.condition_value ?? '';
          switch (rule.condition_type) {
            case 'source': {
              const actual = leadDetails?.source ?? '';
              const aNorm = normalizeSourceToken(actual);
              const vNorm = normalizeSourceToken(val);
              matched =
                Boolean(aNorm && vNorm) &&
                (aNorm === vNorm || aNorm.includes(vNorm));
              break;
            }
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
                  .includes(val.trim().toLowerCase());
              break;
            case 'configuration': {
              const rawCfgs = leadDetails?.configuration_preference;
              const cfgs = Array.isArray(rawCfgs)
                ? rawCfgs
                : typeof rawCfgs === 'string' && rawCfgs.trim()
                  ? [rawCfgs]
                  : [];
              const targetCfg = val.trim().toLowerCase();
              matched =
                Boolean(targetCfg) &&
                cfgs.some((c) => String(c).trim().toLowerCase() === targetCfg);
              break;
            }
          }
          if (matched) {
            if (rule.action_type === 'assign_to_agent' && rule.action_value) {
              if (profileMap.size === 0) {
                return rule.action_value;
              }
              const target = profileMap.get(rule.action_value);
              if (
                target &&
                target.account_role !== 'viewer' &&
                target.is_available !== false
              ) {
                return rule.action_value;
              }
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
  const normalizedRole = role.trim().toLowerCase() || 'agent';
  const { data: profiles } = await db
    .from('profiles')
    .select('user_id')
    .eq('account_id', accountId)
    .eq('account_role', normalizedRole)
    .eq('is_available', true);

  if (!profiles || profiles.length === 0) return undefined;

  const counts = await Promise.all(
    profiles.map(async (p: { user_id: string }) => {
      const { count } = await db
        .from('conversations')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId)
        .eq('assigned_agent_id', p.user_id)
        .eq('status', 'open');
      return { userId: p.user_id, count: count ?? 0 };
    })
  );

  counts.sort((a, b) => a.count - b.count);
  return counts[0]?.userId;
}
