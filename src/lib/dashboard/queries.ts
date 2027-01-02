import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildAgentContactFilter,
  getAgentAssignedContactIds,
} from '@/lib/contacts/agent-scoping';
import {
  daysAgoStart,
  DOW_SHORT_MON_FIRST,
  lastNDayKeys,
  localDayKey,
  mondayIndex,
  startOfLocalDay,
} from './date-utils';
import type {
  ActivityItem,
  ConversationsSeriesPoint,
  DashboardScope,
  MetricsBundle,
  PipelineDonutData,
  PipelineStageSlice,
  ResponseTimeBucket,
  ResponseTimeSummary,
  SourceRoiRow,
} from './types';

// ------------------------------------------------------------
// All client-side aggregation. RLS scopes every query to the
// signed-in user automatically; when `scope?.agentUserId` is supplied
// for an individual sales agent's "Agent View", queries narrow further
// to that agent's assigned conversations, contacts, tasks, and deals
// so metrics match Pipelines and Contacts.
// ------------------------------------------------------------

type DB = SupabaseClient;

function scopeAssigneeIds(scope?: DashboardScope): string[] {
  if (!scope?.agentUserId) return [];
  return Array.from(
    new Set([scope.profileId, scope.agentUserId].filter(Boolean) as string[])
  );
}

// --- 1. Metric cards ---------------------------------------------------

export async function loadMetrics(
  db: DB,
  scope?: DashboardScope
): Promise<MetricsBundle> {
  const todayStart = startOfLocalDay().toISOString();
  const yesterdayStart = daysAgoStart(1).toISOString();
  const thirtyDaysAgo = daysAgoStart(29).toISOString();
  const twentyFourHoursAgo = new Date(
    Date.now() - 24 * 60 * 60 * 1000
  ).toISOString();

  const agentUserId = scope?.agentUserId;
  const assigneeIds = scopeAssigneeIds(scope);

  let openConvCurQ = db
    .from('conversations')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'open');
  let newConvTodayQ = db
    .from('conversations')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'open')
    .gte('created_at', todayStart);
  let newConvYesterdayQ = db
    .from('conversations')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'open')
    .gte('created_at', yesterdayStart)
    .lt('created_at', todayStart);
  let newContactsTodayQ = db
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', todayStart);
  let newContactsYesterdayQ = db
    .from('contacts')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', yesterdayStart)
    .lt('created_at', todayStart);
  let openDealsQ = db
    .from('deals')
    .select(
      'value, status, commission_pct, commission_amount, commission_status'
    )
    .eq('status', 'open');
  let closedDealsQ = db
    .from('deals')
    .select(
      'value, won_value, status, closed_at, updated_at, commission_pct, commission_amount, commission_status'
    )
    .in('status', ['won', 'lost'])
    .or(
      `closed_at.gte.${thirtyDaysAgo},and(closed_at.is.null,updated_at.gte.${thirtyDaysAgo})`
    );
  let messagesTodayQ = db
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_type', 'agent')
    .gte('created_at', todayStart);
  let messagesYesterdayQ = db
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_type', 'agent')
    .gte('created_at', yesterdayStart)
    .lt('created_at', todayStart);

  if (agentUserId) {
    openConvCurQ = openConvCurQ.eq('assigned_agent_id', agentUserId);
    newConvTodayQ = newConvTodayQ.eq('assigned_agent_id', agentUserId);
    newConvYesterdayQ = newConvYesterdayQ.eq('assigned_agent_id', agentUserId);
    messagesTodayQ = messagesTodayQ.eq('sender_id', agentUserId);
    messagesYesterdayQ = messagesYesterdayQ.eq('sender_id', agentUserId);
    if (assigneeIds.length > 0) {
      openDealsQ = openDealsQ.in('assigned_to', assigneeIds);
      closedDealsQ = closedDealsQ.in('assigned_to', assigneeIds);
    }
    const assignedIds = await getAgentAssignedContactIds(
      db,
      agentUserId,
      scope?.profileId
    );
    const contactFilter = buildAgentContactFilter(
      agentUserId,
      scope?.profileId,
      assignedIds
    );
    newContactsTodayQ = newContactsTodayQ.or(contactFilter);
    newContactsYesterdayQ = newContactsYesterdayQ.or(contactFilter);
  }

  const [
    openConvCur,
    newConvToday,
    newConvYesterday,
    newContactsToday,
    newContactsYesterday,
    openDeals,
    closedDeals,
    messagesToday,
    messagesYesterday,
    waConfigRes,
    waFailedRes,
  ] = await Promise.all([
    openConvCurQ,
    newConvTodayQ,
    newConvYesterdayQ,
    newContactsTodayQ,
    newContactsYesterdayQ,
    openDealsQ,
    closedDealsQ,
    messagesTodayQ,
    messagesYesterdayQ,
    db.from('whatsapp_config').select('status').maybeSingle(),
    db
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'failed')
      .gte('created_at', twentyFourHoursAgo),
  ]);

  const openDealsRows = (openDeals.data ?? []) as Array<{
    value: number | null;
    commission_pct?: number | null;
    commission_amount?: number | null;
    commission_status?: string | null;
  }>;
  const openDealsValue = openDealsRows.reduce(
    (sum, d) => sum + (d.value ?? 0),
    0
  );

  const closedRows = (closedDeals.data ?? []) as Array<{
    value: number | null;
    won_value: number | null;
    status: string;
    commission_pct?: number | null;
    commission_amount?: number | null;
    commission_status?: string | null;
  }>;
  let wonDealsValue30d = 0;
  let wonDealsCount30d = 0;
  let lostDealsCount30d = 0;
  let wonCommission30d = 0;
  let pendingCommission = 0;
  for (const row of closedRows) {
    if (row.status === 'won') {
      wonDealsCount30d += 1;
      const val = Number(row.won_value ?? row.value ?? 0);
      wonDealsValue30d += val;
      const comm =
        row.commission_amount != null
          ? Number(row.commission_amount)
          : row.commission_pct != null && val > 0
            ? Math.round((val * Number(row.commission_pct)) / 100)
            : 0;
      wonCommission30d += comm;
      if (comm > 0 && row.commission_status !== 'received') {
        pendingCommission += comm;
      }
    } else if (row.status === 'lost') {
      lostDealsCount30d += 1;
    }
  }
  for (const row of openDealsRows) {
    const val = Number(row.value ?? 0);
    const comm =
      row.commission_amount != null
        ? Number(row.commission_amount)
        : row.commission_pct != null && val > 0
          ? Math.round((val * Number(row.commission_pct)) / 100)
          : 0;
    if (comm > 0 && row.commission_status !== 'received') {
      pendingCommission += comm;
    }
  }

  return {
    activeConversations: {
      current: openConvCur.count ?? 0,
      // "vs yesterday" on a current-state count has no clean answer
      // without snapshots — we show the delta in NEW open conversations
      // today vs yesterday. That's the business-meaningful daily signal.
      previous: (newConvToday.count ?? 0) - (newConvYesterday.count ?? 0),
    },
    newContactsToday: {
      current: newContactsToday.count ?? 0,
      previous: newContactsYesterday.count ?? 0,
    },
    openDealsValue,
    openDealsCount: openDealsRows.length,
    wonDealsValue30d,
    wonDealsCount30d,
    lostDealsCount30d,
    wonCommission30d,
    pendingCommission,
    whatsappConnected: waConfigRes.data?.status === 'connected',
    whatsappFailed24h: waFailedRes.count ?? 0,
    messagesSentToday: {
      current: messagesToday.count ?? 0,
      previous: messagesYesterday.count ?? 0,
    },
  };
}

// --- 2. Conversations over time ---------------------------------------

export async function loadConversationsSeries(
  db: DB,
  rangeDays: number,
  scope?: DashboardScope
): Promise<ConversationsSeriesPoint[]> {
  const start = daysAgoStart(rangeDays - 1).toISOString();
  const keys = lastNDayKeys(rangeDays);
  const buckets = new Map<string, { incoming: number; outgoing: number }>();
  for (const k of keys) buckets.set(k, { incoming: 0, outgoing: 0 });

  let messagesQuery = db
    .from('messages')
    .select('created_at, sender_type')
    .gte('created_at', start)
    .order('created_at', { ascending: true });

  if (scope?.agentUserId) {
    const { data: convRows } = await db
      .from('conversations')
      .select('id')
      .eq('assigned_agent_id', scope.agentUserId);
    const convIds = (convRows ?? []).map((c: { id: string }) => c.id);
    if (convIds.length === 0) {
      return keys.map((day) => ({ day, incoming: 0, outgoing: 0 }));
    }
    messagesQuery = messagesQuery.in('conversation_id', convIds);
  }

  const { data, error } = await messagesQuery;
  if (error) throw error;

  for (const row of (data ?? []) as {
    created_at: string;
    sender_type: string;
  }[]) {
    const key = localDayKey(row.created_at);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (row.sender_type === 'customer') bucket.incoming += 1;
    else bucket.outgoing += 1; // agent + bot both count as outgoing
  }

  return keys.map((day) => ({
    day,
    ...(buckets.get(day) ?? { incoming: 0, outgoing: 0 }),
  }));
}

// --- 3. Pipeline donut -------------------------------------------------

export async function loadPipelineDonut(
  db: DB,
  scope?: DashboardScope
): Promise<PipelineDonutData> {
  const assigneeIds = scopeAssigneeIds(scope);
  let dealsQ = db
    .from('deals')
    .select('stage_id, value, status')
    .eq('status', 'open');
  if (scope?.agentUserId && assigneeIds.length > 0) {
    dealsQ = dealsQ.in('assigned_to', assigneeIds);
  }

  const [stagesRes, dealsRes] = await Promise.all([
    db
      .from('pipeline_stages')
      .select('id, name, color, pipeline_id, position')
      .order('position'),
    dealsQ,
  ]);

  const stages = (stagesRes.data ?? []) as {
    id: string;
    name: string;
    color: string;
  }[];
  const deals = (dealsRes.data ?? []) as {
    stage_id: string;
    value: number | null;
  }[];

  const byStage = new Map<string, { count: number; total: number }>();
  for (const d of deals) {
    const row = byStage.get(d.stage_id) ?? { count: 0, total: 0 };
    row.count += 1;
    row.total += d.value ?? 0;
    byStage.set(d.stage_id, row);
  }

  const slices: PipelineStageSlice[] = stages
    .map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color || '#64748b',
      dealCount: byStage.get(s.id)?.count ?? 0,
      totalValue: byStage.get(s.id)?.total ?? 0,
    }))
    // Hide empty stages from the ring (but we'd still show them in the
    // legend if the user wanted a full breakdown — trimming keeps the
    // visual clean for the common case).
    .filter((s) => s.totalValue > 0 || s.dealCount > 0);

  return {
    stages: slices,
    totalValue: slices.reduce((sum, s) => sum + s.totalValue, 0),
  };
}

// --- 4. Response time by day of week ----------------------------------

export async function loadResponseTime(
  db: DB,
  scope?: DashboardScope
): Promise<ResponseTimeSummary> {
  // Pull the last 14 days of messages in one shot, then walk per
  // conversation to find each "first inbound" → "first subsequent
  // outbound" pair. 14 days gives us both "this week" + "last week"
  // with enough overlap if the user opens the dashboard late on a
  // Monday.
  const fourteenDaysAgo = daysAgoStart(13).toISOString();
  let messagesQuery = db
    .from('messages')
    .select('conversation_id, sender_type, created_at')
    .gte('created_at', fourteenDaysAgo)
    .order('conversation_id', { ascending: true })
    .order('created_at', { ascending: true });

  if (scope?.agentUserId) {
    const { data: convRows } = await db
      .from('conversations')
      .select('id')
      .eq('assigned_agent_id', scope.agentUserId);
    const convIds = (convRows ?? []).map((c: { id: string }) => c.id);
    if (convIds.length === 0) {
      return {
        buckets: Array.from({ length: 7 }, (_, dow) => ({
          dow,
          avgMinutes: null,
          samples: 0,
        })),
        thisWeekAvg: null,
        lastWeekAvg: null,
      };
    }
    messagesQuery = messagesQuery.in('conversation_id', convIds);
  }

  const { data, error } = await messagesQuery;
  if (error) throw error;

  const rows = (data ?? []) as {
    conversation_id: string;
    sender_type: string;
    created_at: string;
  }[];

  // Group per conversation, pair unreplied customer messages with the
  // next outbound message from the agent/bot. A single customer message
  // can only count once (avoids inflating averages if the customer
  // double-messages while the agent takes time to reply).
  interface Sample {
    customerAt: Date;
    responseAt: Date;
  }
  const samples: Sample[] = [];

  let currentConv = '';
  let pendingCustomer: Date | null = null;
  for (const row of rows) {
    if (row.conversation_id !== currentConv) {
      currentConv = row.conversation_id;
      pendingCustomer = null;
    }
    const ts = new Date(row.created_at);
    if (row.sender_type === 'customer') {
      if (!pendingCustomer) pendingCustomer = ts;
    } else if (pendingCustomer) {
      samples.push({ customerAt: pendingCustomer, responseAt: ts });
      pendingCustomer = null;
    }
  }

  const now = new Date();
  const thisWeekStart = daysAgoStart(mondayIndex(now));
  const lastWeekStart = daysAgoStart(mondayIndex(now) + 7);

  // Per-day-of-week buckets, averaged over both weeks' worth of data
  // so each bar has more samples to stand on. If a day has no samples
  // its avgMinutes stays null and the chart renders the bar muted.
  const byDow = new Map<number, number[]>();
  for (let i = 0; i < 7; i++) byDow.set(i, []);
  const thisWeekMins: number[] = [];
  const lastWeekMins: number[] = [];

  for (const s of samples) {
    const diffMin = (s.responseAt.getTime() - s.customerAt.getTime()) / 60_000;
    if (diffMin < 0) continue;
    const dow = mondayIndex(s.customerAt);
    byDow.get(dow)!.push(diffMin);
    if (s.customerAt >= thisWeekStart) {
      thisWeekMins.push(diffMin);
    } else if (s.customerAt >= lastWeekStart && s.customerAt < thisWeekStart) {
      lastWeekMins.push(diffMin);
    }
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? null : arr.reduce((a, b) => a + b, 0) / arr.length;

  const buckets: ResponseTimeBucket[] = Array.from({ length: 7 }, (_, dow) => {
    const samples = byDow.get(dow) ?? [];
    return {
      dow,
      avgMinutes: avg(samples),
      samples: samples.length,
    };
  });

  // Silence unused-label warnings — keep the arrays explicitly named
  // for readability above.
  void DOW_SHORT_MON_FIRST;

  return {
    buckets,
    thisWeekAvg: avg(thisWeekMins),
    lastWeekAvg: avg(lastWeekMins),
  };
}

// --- 5. Activity feed --------------------------------------------------

export async function loadActivity(
  db: DB,
  limit = 20,
  includeGrowthActivity = true,
  scope?: DashboardScope
): Promise<ActivityItem[]> {
  // Pull ~10 from each source (plenty of headroom after merge-sort),
  // then interleave by timestamp. The individual per-table limits
  // keep the payload small; the final limit is enforced after sort.
  const emptyRows = Promise.resolve({ data: [] as unknown[], error: null });
  const agentUserId = scope?.agentUserId;
  const assigneeIds = scopeAssigneeIds(scope);

  let msgsQ = db
    .from('messages')
    .select(
      'id, content_text, sender_type, created_at, conversation_id, conversations!inner(contact_id, assigned_agent_id, contacts(name, phone))'
    )
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(10);

  let contactsQ = db
    .from('contacts')
    .select('id, name, phone, created_at')
    .order('created_at', { ascending: false })
    .limit(10);

  let dealsQ = db
    .from('deals')
    .select(
      'id, title, updated_at, stage:pipeline_stages!deals_stage_id_fkey(name)'
    )
    .order('updated_at', { ascending: false })
    .limit(10);

  if (agentUserId) {
    msgsQ = msgsQ.eq('conversations.assigned_agent_id', agentUserId);
    const assignedIds = await getAgentAssignedContactIds(
      db,
      agentUserId,
      scope?.profileId
    );
    const contactFilter = buildAgentContactFilter(
      agentUserId,
      scope?.profileId,
      assignedIds
    );
    contactsQ = contactsQ.or(contactFilter);
    if (assigneeIds.length > 0) {
      dealsQ = dealsQ.in('assigned_to', assigneeIds);
    }
  }

  const [msgs, contacts, deals, broadcasts, autoLogs] = await Promise.all([
    msgsQ,
    contactsQ,
    dealsQ,
    includeGrowthActivity && !agentUserId
      ? db
          .from('broadcasts')
          .select('id, name, status, total_recipients, created_at')
          .order('created_at', { ascending: false })
          .limit(5)
      : emptyRows,
    includeGrowthActivity && !agentUserId
      ? db
          .from('automation_logs')
          .select(
            'id, trigger_event, status, created_at, automation:automations(name), contact:contacts(name, phone)'
          )
          .order('created_at', { ascending: false })
          .limit(10)
      : emptyRows,
  ]);

  const items: ActivityItem[] = [];

  // PostgREST returns nested selections as arrays by default, even when
  // the foreign key is 1:1. We normalise by taking [0] on each level.
  for (const m of (msgs.data ?? []) as unknown as Array<{
    id: string;
    content_text: string | null;
    created_at: string;
    conversation_id: string;
    conversations:
      | {
          contact_id: string | null;
          contacts:
            | { name: string | null; phone: string }[]
            | { name: string | null; phone: string }
            | null;
        }[]
      | {
          contact_id: string | null;
          contacts:
            | { name: string | null; phone: string }[]
            | { name: string | null; phone: string }
            | null;
        }
      | null;
  }>) {
    const conv = Array.isArray(m.conversations)
      ? m.conversations[0]
      : m.conversations;
    const contact = Array.isArray(conv?.contacts)
      ? conv?.contacts[0]
      : conv?.contacts;
    const who = contact?.name || contact?.phone || 'Unknown';
    items.push({
      id: `msg-${m.id}`,
      kind: 'message',
      text: `New message from ${who}`,
      at: m.created_at,
      href: `/inbox?c=${m.conversation_id}`,
    });
  }

  for (const c of (contacts.data ?? []) as Array<{
    id: string;
    name: string | null;
    phone: string;
    created_at: string;
  }>) {
    items.push({
      id: `contact-${c.id}`,
      kind: 'contact',
      text: `New contact: ${c.name || c.phone}`,
      at: c.created_at,
      href: '/contacts',
    });
  }

  for (const d of (deals.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    updated_at: string;
    stage: { name: string }[] | { name: string } | null;
  }>) {
    const stage = Array.isArray(d.stage) ? d.stage[0] : d.stage;
    items.push({
      id: `deal-${d.id}`,
      kind: 'deal',
      text: stage?.name
        ? `Deal "${d.title}" in ${stage.name}`
        : `Deal "${d.title}" updated`,
      at: d.updated_at,
      href: '/pipelines',
    });
  }

  for (const b of (broadcasts.data ?? []) as Array<{
    id: string;
    name: string;
    status: string;
    total_recipients: number;
    created_at: string;
  }>) {
    const label =
      b.status === 'sent'
        ? `sent to ${b.total_recipients} contacts`
        : `${b.status} (${b.total_recipients} recipients)`;
    items.push({
      id: `broadcast-${b.id}`,
      kind: 'broadcast',
      text: `Broadcast "${b.name}" ${label}`,
      at: b.created_at,
      href: '/broadcasts',
    });
  }

  for (const l of (autoLogs.data ?? []) as unknown as Array<{
    id: string;
    trigger_event: string;
    status: string;
    created_at: string;
    automation: { name: string }[] | { name: string } | null;
    contact:
      | { name: string | null; phone: string }[]
      | { name: string | null; phone: string }
      | null;
  }>) {
    const automation = Array.isArray(l.automation)
      ? l.automation[0]
      : l.automation;
    const contact = Array.isArray(l.contact) ? l.contact[0] : l.contact;
    const who = contact?.name || contact?.phone || 'a contact';
    const autoName = automation?.name || 'Automation';
    items.push({
      id: `auto-${l.id}`,
      kind: 'automation',
      text: `Automation "${autoName}" ${l.status === 'failed' ? 'failed for' : 'triggered for'} ${who}`,
      at: l.created_at,
    });
  }

  return items
    .sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : 0))
    .slice(0, limit);
}

// --- 6. Team Performance -----------------------------------------------

import type { AgentPerformance } from './types';

export async function loadTeamPerformance(
  db: DB,
  rangeDays = 30
): Promise<AgentPerformance[]> {
  const start = daysAgoStart(rangeDays - 1).toISOString();
  const today = new Date();
  const monthStartObj = new Date(today.getFullYear(), today.getMonth(), 1);
  const firstDayOfMonth = monthStartObj.toISOString().split('T')[0];
  const monthStartIso = monthStartObj.toISOString();
  const queryStart = monthStartIso < start ? monthStartIso : start;

  // 1. Fetch active sales-capable team members (exclude read-only viewers)
  const { data: profilesRes, error: pErr } = await db
    .from('profiles')
    .select('user_id, full_name, avatar_url, account_role, is_available');
  if (pErr) throw pErr;

  const agents = (
    (profilesRes ?? []) as {
      user_id: string;
      full_name: string;
      avatar_url: string | null;
      account_role: string;
      is_available: boolean;
    }[]
  ).filter((p) => p.account_role !== 'viewer');

  // 2. Fetch conversations to link contacts to agents (leads worked) and get openLeadsCount
  const { data: convosRes, error: cErr } = await db
    .from('conversations')
    .select('assigned_agent_id, contact_id, status')
    .not('assigned_agent_id', 'is', null);
  if (cErr) throw cErr;

  const contactToAgent = new Map<string, string>();
  const leadsWorkedByAgent = new Map<string, number>();
  const openLeadsByAgent = new Map<string, number>();

  for (const c of (convosRes ?? []) as {
    assigned_agent_id: string;
    contact_id: string;
    status: string;
  }[]) {
    contactToAgent.set(c.contact_id, c.assigned_agent_id);
    leadsWorkedByAgent.set(
      c.assigned_agent_id,
      (leadsWorkedByAgent.get(c.assigned_agent_id) ?? 0) + 1
    );
    if (c.status === 'open') {
      openLeadsByAgent.set(
        c.assigned_agent_id,
        (openLeadsByAgent.get(c.assigned_agent_id) ?? 0) + 1
      );
    }
  }

  // 3. Fetch site visits (rate window + strict current calendar month)
  const { data: visitsRes, error: vErr } = await db
    .from('site_visits')
    .select('status, contact_id, assigned_agent_id, scheduled_at, created_at')
    .gte('created_at', queryStart);
  if (vErr) throw vErr;

  const visitsByAgent = new Map<
    string,
    { completed: number; noShow: number }
  >();
  const visitsThisMonthByAgent = new Map<string, number>();
  for (const v of (visitsRes ?? []) as {
    status: string;
    contact_id: string;
    assigned_agent_id?: string | null;
    scheduled_at?: string | null;
    created_at?: string | null;
  }[]) {
    const agentId = v.assigned_agent_id || contactToAgent.get(v.contact_id);
    if (!agentId) continue;

    const visitTs = v.scheduled_at || v.created_at;
    if (!visitTs || visitTs >= start) {
      const stats = visitsByAgent.get(agentId) ?? { completed: 0, noShow: 0 };
      if (v.status === 'completed') stats.completed++;
      else if (v.status === 'no_show') stats.noShow++;
      visitsByAgent.set(agentId, stats);
    }

    if (v.status === 'completed' && (!visitTs || visitTs >= monthStartIso)) {
      visitsThisMonthByAgent.set(
        agentId,
        (visitsThisMonthByAgent.get(agentId) ?? 0) + 1
      );
    }
  }

  // 4. Fetch deals (conversion rate + monthly won bookings)
  // deals.assigned_to stores profiles.id (not user_id) — join profiles
  // to convert to user_id so dealsByAgent is keyed consistently.
  const { data: dealsRes, error: dErr } = await db
    .from('deals')
    .select(
      'assigned_to, status, closed_at, updated_at, assignee:profiles!deals_assigned_to_fkey(user_id)'
    )
    .not('assigned_to', 'is', null);
  if (dErr) throw dErr;

  const dealsByAgent = new Map<string, { won: number; closed: number }>();
  const bookingsThisMonthByAgent = new Map<string, number>();
  for (const d of (dealsRes ?? []) as {
    assigned_to: string;
    status: string;
    closed_at?: string | null;
    updated_at?: string | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    assignee: any;
  }[]) {
    if (d.status !== 'won' && d.status !== 'lost') continue;
    const agentUserId: string | null = Array.isArray(d.assignee)
      ? d.assignee[0]?.user_id
      : d.assignee?.user_id;
    if (!agentUserId) continue;

    const stats = dealsByAgent.get(agentUserId) ?? { won: 0, closed: 0 };
    stats.closed++;
    if (d.status === 'won') {
      stats.won++;
      const closedTs = d.closed_at || d.updated_at;
      if (!closedTs || closedTs >= monthStartIso) {
        bookingsThisMonthByAgent.set(
          agentUserId,
          (bookingsThisMonthByAgent.get(agentUserId) ?? 0) + 1
        );
      }
    }
    dealsByAgent.set(agentUserId, stats);
  }

  // 5. Fetch messages (response time)
  // Re-use logic from loadResponseTime to pair customer message with agent reply
  const { data: msgsRes, error: mErr } = await db
    .from('messages')
    .select('conversation_id, sender_type, sender_id, created_at')
    .gte('created_at', start)
    .order('conversation_id', { ascending: true })
    .order('created_at', { ascending: true });
  if (mErr) throw mErr;

  const msgs = (msgsRes ?? []) as {
    conversation_id: string;
    sender_type: string;
    sender_id: string | null;
    created_at: string;
  }[];

  const responseTimesByAgent = new Map<string, number[]>();
  let currentConv = '';
  let pendingCustomer: Date | null = null;

  for (const row of msgs) {
    if (row.conversation_id !== currentConv) {
      currentConv = row.conversation_id;
      pendingCustomer = null;
    }
    const ts = new Date(row.created_at);
    if (row.sender_type === 'customer') {
      if (!pendingCustomer) pendingCustomer = ts;
    } else if (
      pendingCustomer &&
      row.sender_type === 'agent' &&
      row.sender_id
    ) {
      const diffMin = (ts.getTime() - pendingCustomer.getTime()) / 60_000;
      if (diffMin >= 0) {
        const arr = responseTimesByAgent.get(row.sender_id) ?? [];
        arr.push(diffMin);
        responseTimesByAgent.set(row.sender_id, arr);
      }
      pendingCustomer = null;
    } else if (pendingCustomer && row.sender_type === 'bot') {
      // bot replied, reset pending so we don't attribute bot's speed to an agent later
      pendingCustomer = null;
    }
  }

  // 6. Fetch stale leads — count per assigned agent.
  // Use deals.assigned_to as primary source so leads without a WhatsApp
  // conversation (manually added) are included in the stale count.
  // deals.assigned_to stores profiles.id — join profiles for user_id.
  const fortyEightHoursAgo = new Date(
    Date.now() - 48 * 60 * 60 * 1000
  ).toISOString();
  const { data: staleDealsRes } = await db
    .from('deals')
    .select(
      'assigned_to, stage:pipeline_stages!deals_stage_id_fkey(name), contact:contacts(conversations(assigned_agent_id)), assignee:profiles!deals_assigned_to_fkey(user_id)'
    )
    .lt('updated_at', fortyEightHoursAgo)
    .not('stage_id', 'is', null);

  const staleLeadsByAgent = new Map<string, number>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const d of (staleDealsRes ?? []) as any[]) {
    const stageName = d.stage?.name;
    if (!['New', 'Contacted'].includes(stageName)) continue;

    // Resolve user_id from the joined profile
    const agentUserId: string | null = Array.isArray(d.assignee)
      ? d.assignee[0]?.user_id
      : d.assignee?.user_id;

    // Fall back to conversation assignee if no deal-level assignment
    const convs = Array.isArray(d.contact?.conversations)
      ? d.contact.conversations
      : [d.contact?.conversations];
    const convAgentId = convs.find(
      (c: { assigned_agent_id?: string | null }) => c?.assigned_agent_id
    )?.assigned_agent_id;

    const agentId = agentUserId ?? convAgentId ?? null;
    if (agentId) {
      staleLeadsByAgent.set(agentId, (staleLeadsByAgent.get(agentId) ?? 0) + 1);
    }
  }

  // 7. Fetch agent_targets
  const { data: targetsRes } = await db
    .from('agent_targets')
    .select('agent_id, target_visits, target_bookings')
    .eq('period_start', firstDayOfMonth);

  const targetsByAgent = new Map<string, number>();
  const targetsBookingsByAgent = new Map<string, number>();
  for (const t of (targetsRes ?? []) as {
    agent_id: string;
    target_visits: number;
    target_bookings?: number;
  }[]) {
    targetsByAgent.set(t.agent_id, t.target_visits);
    if (typeof t.target_bookings === 'number') {
      targetsBookingsByAgent.set(t.agent_id, t.target_bookings);
    }
  }

  // Assemble the result
  return agents.map((agent) => {
    const visits = visitsByAgent.get(agent.user_id) ?? {
      completed: 0,
      noShow: 0,
    };
    const deals = dealsByAgent.get(agent.user_id) ?? { won: 0, closed: 0 };
    const responseTimes = responseTimesByAgent.get(agent.user_id) ?? [];

    const avgResponseTimeMin =
      responseTimes.length > 0
        ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
        : null;

    const totalVisits = visits.completed + visits.noShow;
    const noShowRate =
      totalVisits > 0 ? (visits.noShow / totalVisits) * 100 : null;

    const conversionRate =
      deals.closed > 0 ? (deals.won / deals.closed) * 100 : null;

    return {
      agentId: agent.user_id,
      name: agent.full_name || 'Unknown',
      avatarUrl: agent.avatar_url,
      role: agent.account_role,
      avgResponseTimeMin,
      leadsWorked: leadsWorkedByAgent.get(agent.user_id) ?? 0,
      visitsCompleted: visits.completed,
      noShowRate,
      conversionRate,
      openLeadsCount: openLeadsByAgent.get(agent.user_id) ?? 0,
      isAvailable: agent.is_available ?? true,
      staleLeadCount: staleLeadsByAgent.get(agent.user_id) ?? 0,
      targetVisits: targetsByAgent.get(agent.user_id) ?? null,
      targetBookings: targetsBookingsByAgent.get(agent.user_id) ?? null,
      actualVisitsThisMonth: visitsThisMonthByAgent.get(agent.user_id) ?? 0,
      actualBookingsThisMonth: bookingsThisMonthByAgent.get(agent.user_id) ?? 0,
    };
  });
}

export async function getFollowupsDueCount(
  db: DB,
  scope?: DashboardScope
): Promise<{ count: number; overdue: number }> {
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const thirtyMinsAgo = new Date(Date.now() - 30 * 60000).toISOString();

  let tasksDueQ = db
    .from('tasks')
    .select('*', { count: 'exact', head: true })
    .eq('done', false)
    .lte('due_at', todayEnd.toISOString());
  let tasksOverdueQ = db
    .from('tasks')
    .select('*', { count: 'exact', head: true })
    .eq('done', false)
    .lt('due_at', todayStart.toISOString());
  let convsDueQ = db
    .from('conversations')
    .select('*', { count: 'exact', head: true })
    .not('first_unanswered_at', 'is', null);
  let convsOverdueQ = db
    .from('conversations')
    .select('*', { count: 'exact', head: true })
    .lt('first_unanswered_at', thirtyMinsAgo);

  if (scope?.agentUserId) {
    tasksDueQ = tasksDueQ.eq('assigned_to', scope.agentUserId);
    tasksOverdueQ = tasksOverdueQ.eq('assigned_to', scope.agentUserId);
    convsDueQ = convsDueQ.eq('assigned_agent_id', scope.agentUserId);
    convsOverdueQ = convsOverdueQ.eq('assigned_agent_id', scope.agentUserId);
  }

  const [tasksCount, tasksOverdue, convsCount, convsOverdue] =
    await Promise.all([tasksDueQ, tasksOverdueQ, convsDueQ, convsOverdueQ]);

  const count = (tasksCount.count ?? 0) + (convsCount.count ?? 0);
  const overdue = (tasksOverdue.count ?? 0) + (convsOverdue.count ?? 0);

  return { count, overdue };
}

/**
 * Aggregates lead, visit, won deal, and open pipeline value per acquisition
 * source (`lead_details.source`), sorted by pipeline value descending then leads.
 */
export async function loadSourceRoi(
  db: DB,
  scope?: DashboardScope
): Promise<SourceRoiRow[]> {
  const assigneeIds = scopeAssigneeIds(scope);
  let allowedContactSet: Set<string> | null = null;
  if (scope?.agentUserId) {
    const ids = await getAgentAssignedContactIds(
      db,
      scope.agentUserId,
      scope.profileId
    );
    allowedContactSet = new Set(ids);
  }

  const [leadDetailsRes, visitsRes, dealsRes] = await Promise.all([
    db.from('lead_details').select('contact_id, source'),
    db.from('site_visits').select('contact_id'),
    db
      .from('deals')
      .select('contact_id, status, value, won_value, assigned_to'),
  ]);

  const contactSource = new Map<string, string>();
  const ensureBucket = (
    map: Map<string, SourceRoiRow>,
    src: string
  ): SourceRoiRow => {
    const existing = map.get(src);
    if (existing) return existing;
    const next: SourceRoiRow = {
      source: src,
      leads: 0,
      visits: 0,
      wonDeals: 0,
      pipelineValue: 0,
    };
    map.set(src, next);
    return next;
  };

  const bySource = new Map<string, SourceRoiRow>();

  for (const row of (leadDetailsRes.data ?? []) as Array<{
    contact_id: string | null;
    source: string | null;
  }>) {
    if (!row.contact_id) continue;
    if (allowedContactSet && !allowedContactSet.has(row.contact_id)) continue;
    const src = row.source?.trim() || 'Manual Entry';
    contactSource.set(row.contact_id, src);
    ensureBucket(bySource, src).leads += 1;
  }

  for (const v of (visitsRes.data ?? []) as Array<{
    contact_id: string | null;
  }>) {
    if (!v.contact_id) continue;
    const src = contactSource.get(v.contact_id);
    if (!src) continue;
    ensureBucket(bySource, src).visits += 1;
  }

  for (const d of (dealsRes.data ?? []) as Array<{
    contact_id: string | null;
    status: string;
    value: number | null;
    won_value: number | null;
    assigned_to: string | null;
  }>) {
    if (
      scope?.agentUserId &&
      assigneeIds.length > 0 &&
      (!d.assigned_to || !assigneeIds.includes(d.assigned_to))
    ) {
      continue;
    }
    if (!d.contact_id) continue;
    const src = contactSource.get(d.contact_id);
    if (!src) continue;
    const bucket = ensureBucket(bySource, src);
    if (d.status === 'won') {
      bucket.wonDeals += 1;
      bucket.pipelineValue += Number(d.won_value ?? d.value ?? 0);
    } else if (d.status === 'open') {
      bucket.pipelineValue += Number(d.value ?? 0);
    }
  }

  return Array.from(bySource.values())
    .sort((a, b) => b.pipelineValue - a.pipelineValue || b.leads - a.leads)
    .slice(0, 6);
}
