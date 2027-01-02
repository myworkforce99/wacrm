// Shared result shapes the dashboard components consume. Centralised
// here so each component stays thin and the page-level loader wires
// them up without type gymnastics.

export interface MetricDelta {
  current: number;
  previous: number;
}

export interface DashboardScope {
  /** Auth user ID when scoped to a single sales agent; omitted for manager view. */
  agentUserId?: string;
  /** Profile UUID (`profiles.id`) matching `deals.assigned_to`. */
  profileId?: string;
}

export interface MetricsBundle {
  activeConversations: MetricDelta;
  newContactsToday: MetricDelta;
  openDealsValue: number;
  openDealsCount: number;
  wonDealsValue30d: number;
  wonDealsCount30d: number;
  lostDealsCount30d: number;
  wonCommission30d?: number;
  pendingCommission?: number;
  whatsappConnected: boolean;
  whatsappFailed24h: number;
  messagesSentToday: MetricDelta;
}

export interface SourceRoiRow {
  source: string;
  leads: number;
  visits: number;
  wonDeals: number;
  pipelineValue: number;
}

export interface ConversationsSeriesPoint {
  day: string; // YYYY-MM-DD local
  incoming: number;
  outgoing: number;
}

export interface PipelineStageSlice {
  id: string;
  name: string;
  color: string;
  dealCount: number;
  totalValue: number;
}

export interface PipelineDonutData {
  stages: PipelineStageSlice[];
  totalValue: number;
}

export interface ResponseTimeBucket {
  /** 0 = Mon … 6 = Sun (Monday-first). */
  dow: number;
  /** Average first-response time in minutes. Null means no samples. */
  avgMinutes: number | null;
  samples: number;
}

export interface ResponseTimeSummary {
  buckets: ResponseTimeBucket[];
  thisWeekAvg: number | null;
  lastWeekAvg: number | null;
}

export type ActivityKind =
  'message' | 'deal' | 'broadcast' | 'automation' | 'contact';

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  /** Primary line of text rendered in the feed. Pre-formatted. */
  text: string;
  /** ISO timestamp the item happened at, drives relative-time + sort. */
  at: string;
  /** Optional deep-link for the whole row (not all items have a target). */
  href?: string;
}

export interface AgentPerformance {
  agentId: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  avgResponseTimeMin: number | null;
  leadsWorked: number;
  visitsCompleted: number;
  noShowRate: number | null;
  conversionRate: number | null;
  // new B2B team fields
  openLeadsCount: number; // currently open conversations assigned to this agent
  isAvailable: boolean; // from profiles.is_available (Section S2)
  staleLeadCount: number; // leads with deals.updated_at > 48h ago in early stages
  targetVisits: number | null; // from agent_targets for current calendar month
  targetBookings?: number | null; // from agent_targets for current calendar month
  actualVisitsThisMonth: number; // completed site visits this calendar month
  actualBookingsThisMonth?: number; // won deals closed this calendar month
}
