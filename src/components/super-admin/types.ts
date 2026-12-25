export type SuperAdminTab =
  | 'overview'
  | 'tenants'
  | 'plans'
  | 'whatsapp'
  | 'ai'
  | 'queues'
  | 'health'
  | 'support'
  | 'governance'
  | 'platform';

export interface TenantItem {
  id: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  subscription_status:
    'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';
  plan_tier: 'starter' | 'growth' | 'pro';
  seat_limit: number;
  current_period_end: string | null;
  ai_monthly_token_limit: number | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  member_count: number;
  ai_tokens_this_month: number;
  created_at: string;
  whatsapp: {
    configured: boolean;
    phone_number_id?: string | null;
    waba_id?: string | null;
    status?: string | null;
    onboarding_method?: string | null;
    registered_at?: string | null;
    last_registration_error?: string | null;
    mirror_inbound_media?: boolean;
  };
}

export interface AnalyticsResponse {
  ai_window_days: number;
  message_window_days: number;
  kpis: {
    total_workspaces: number;
    active_paying: number;
    trialing: number;
    past_due_or_paused: number;
    canceled: number;
    trials_expiring_soon: number;
    estimated_mrr_usd: number;
    mrr_currency?: string;
    ai_tokens_window: number;
    ai_calls_window: number;
  };
  by_plan_tier: Array<{
    tier: 'starter' | 'growth' | 'pro';
    count: number;
    active_count: number;
    trialing_count: number;
    mrr_usd: number;
  }>;
  by_subscription_status: Array<{
    status: string;
    count: number;
  }>;
  at_risk_workspaces: Array<{
    id: string;
    name: string;
    plan_tier: 'starter' | 'growth' | 'pro';
    subscription_status: string;
    current_period_end: string | null;
    seat_limit: number;
    risk_reason: 'trial_expired' | 'trial_expiring_72h' | 'past_due' | 'paused';
    hours_remaining: number | null;
  }>;
  ai_daily: Array<{
    date: string;
    total_tokens: number;
    calls: number;
    gemini: number;
    openai: number;
    anthropic: number;
    auto_reply: number;
    draft: number;
    inbound_email: number;
    social_caption: number;
    playground: number;
  }>;
  messages_daily: Array<{
    date: string;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    total: number;
  }>;
  message_totals: {
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    total: number;
    failure_rate_pct: number;
  };
}

export interface TenantDetailResponse {
  tenant: {
    id: string;
    name: string;
    owner_user_id: string | null;
    subscription_status:
      'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';
    plan_tier: 'starter' | 'growth' | 'pro';
    seat_limit: number;
    current_period_end: string | null;
    default_currency: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    ai_monthly_token_limit: number | null;
    ai_tokens_this_month: number;
    inbound_email_prefix: string | null;
    portal_connections: Record<
      string,
      {
        connected?: boolean;
        connected_at?: string;
        test_lead_received?: boolean;
        key_prefix?: string;
      }
    > | null;
    settings: Record<string, unknown> | null;
    created_at: string;
    updated_at: string;
  };
  members: Array<{
    id: string;
    user_id: string;
    full_name: string | null;
    email: string | null;
    account_role: string;
    is_available: boolean;
    preferred_locale: string | null;
    created_at: string;
  }>;
  pending_invitations: Array<{
    id: string;
    role: string;
    label: string | null;
    created_at: string;
    expires_at: string;
  }>;
  counts: {
    contacts: number;
    conversations: number;
    properties: number;
    site_visits: number;
    deals: number;
  };
  api_keys: Array<{
    id: string;
    name: string;
    key_prefix: string;
    scopes: string[];
    last_used_at: string | null;
    expires_at: string | null;
    created_at: string;
  }>;
  social_accounts: Array<{
    id: string;
    platform: string;
    display_name: string;
    platform_user_id: string;
    token_expires_at: string | null;
    is_active: boolean;
    created_at: string;
  }>;
  whatsapp: {
    configured: boolean;
    phone_number_id?: string;
    waba_id?: string | null;
    business_id?: string | null;
    onboarding_method?: string;
    status?: string;
    connected_at?: string | null;
    registered_at?: string | null;
    subscribed_apps_at?: string | null;
    webhook_subscribed_at?: string | null;
    embedded_signup_completed_at?: string | null;
    last_registration_error?: string | null;
    mirror_inbound_media?: boolean;
    has_access_token?: boolean;
    has_verify_token?: boolean;
    has_pin?: boolean;
    updated_at?: string;
  };
  audit_logs: Array<{
    id: string;
    actor_user_id: string | null;
    actor_email: string | null;
    action: string;
    entity_type: string | null;
    entity_id: string | null;
    ip_address: string | null;
    created_at: string;
  }>;
}

export interface WhatsAppProbeResult {
  live: boolean;
  checks: Record<string, boolean | null>;
  errors?: string[];
  phone_info?: {
    verified_name?: string;
    display_phone_number?: string;
  } | null;
}

export interface WhatsAppDetailsResponse {
  configured: boolean;
  config: {
    phone_number_id: string;
    waba_id: string | null;
    business_id: string | null;
    onboarding_method: string;
    status: string;
    registered_at: string | null;
    subscribed_apps_at: string | null;
    last_registration_error: string | null;
    mirror_inbound_media: boolean;
    has_access_token: boolean;
    has_verify_token: boolean;
    has_pin: boolean;
    updated_at: string;
  } | null;
  probe?: WhatsAppProbeResult;
}

export interface AiUsageResponse {
  window_days: number;
  month_start?: string;
  totals: {
    calls: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  by_tenant: Array<{
    account_id: string;
    account_name: string;
    plan_tier: string;
    ai_monthly_token_limit: number | null;
    calls: number;
    total_tokens: number;
    monthly_tokens?: number;
  }>;
  by_model: Array<{
    provider: string;
    model: string;
    calls: number;
    total_tokens: number;
  }>;
  by_mode: Array<{
    mode: string;
    calls: number;
    total_tokens: number;
  }>;
  platform_settings: {
    ai_provider: 'openai' | 'anthropic' | 'gemini' | null;
    ai_model: string | null;
  };
  effective_ai: { provider: string; model: string } | null;
  env_status: {
    hasGeminiKey: boolean;
    hasOpenAiKey: boolean;
    hasAnthropicKey: boolean;
    hasEmbeddingsKey: boolean;
    envProvider: string | null;
    envModel: string | null;
  };
}

export interface HealthResponse {
  env: {
    inbound_email_domain: string | null;
    inbound_email_configured: boolean;
    cron_secret_configured: boolean;
    internal_api_secret_configured: boolean;
    meta_app_configured: boolean;
    meta_embedded_signup_configured: boolean;
    stripe_configured: boolean;
    encryption_key_configured: boolean;
    ai: {
      hasGeminiKey: boolean;
      hasOpenAiKey: boolean;
      hasAnthropicKey: boolean;
      hasEmbeddingsKey: boolean;
    };
  };
  whatsapp_summary: {
    total_configured: number;
    healthy_count: number;
    unhealthy: Array<{
      account_id: string;
      account_name: string;
      phone_number_id: string;
      status: string;
      registered_at: string | null;
      last_registration_error: string | null;
    }>;
  };
  queue_summary?: {
    stalled_flow_runs: number;
    failed_flow_runs: number;
    disabled_webhooks: number;
    degraded_webhooks: number;
    stuck_broadcasts: number;
    failed_broadcasts: number;
    overdue_automations: number;
    failed_social_posts: number;
  };
  failed_social_posts: Array<{
    id: string;
    account_name: string;
    platform: string;
    failure_reason: string | null;
    retry_count: number;
    last_attempt_at: string | null;
  }>;
  failed_automation_logs: Array<{
    id: string;
    account_name: string;
    error_message: string | null;
    created_at: string;
  }>;
}

export interface MessagingFailuresResponse {
  window_days: number;
  total_failures: number;
  by_error_code: Array<{
    error_code: number | null;
    error_title: string | null;
    count: number;
    hint: string | null;
    latest_at: string;
    affected_accounts: number;
  }>;
  failures: Array<{
    id: string;
    account_id: string;
    account_name: string;
    conversation_id: string;
    contact_id: string | null;
    content_type: string;
    template_name: string | null;
    error_code: number | null;
    error_title: string | null;
    error_details: string | null;
    created_at: string;
  }>;
}

export interface SocialWatchdogResponse {
  expiring_within_days: number;
  total_flagged: number;
  accounts: Array<{
    id: string;
    account_id: string;
    account_name: string;
    platform: string;
    display_name: string;
    platform_user_id: string;
    token_expires_at: string | null;
    hours_until_expiry: number | null;
    is_active: boolean;
    health_status: 'disconnected' | 'expired' | 'expiring_soon';
    updated_at: string;
  }>;
}

export interface TemplateSyncResponse {
  success: boolean;
  sync: {
    total: number;
    inserted: number;
    updated: number;
    truncated: boolean;
    errors: Array<{ name: string; language: string; message: string }>;
  };
  starters: {
    submitted: number;
    skipped: number;
    failed: Array<{ name: string; language: string; message: string }>;
  } | null;
}

export interface QueuesResponse {
  counts: {
    social_posts: number;
    broadcasts: number;
    flow_runs: number;
    automation_pending: number;
    webhook_endpoints: number;
  };
  social_posts: Array<{
    id: string;
    account_id: string;
    account_name: string;
    social_account_id: string;
    platform: string;
    display_name: string | null;
    status: string;
    failure_reason: string | null;
    retry_count: number;
    scheduled_at: string | null;
    last_attempt_at: string | null;
    created_at: string;
  }>;
  broadcasts: Array<{
    id: string;
    account_id: string;
    account_name: string;
    name: string;
    template_name: string;
    template_language: string;
    status: string;
    total_recipients: number;
    sent_count: number;
    delivered_count: number;
    failed_count: number;
    delivery_locked_at: string | null;
    created_at: string;
    updated_at: string;
  }>;
  flow_runs: Array<{
    id: string;
    flow_id: string;
    flow_name: string | null;
    account_id: string;
    account_name: string;
    contact_id: string | null;
    conversation_id: string | null;
    status: string;
    current_node_key: string | null;
    reprompt_count: number;
    end_reason: string | null;
    started_at: string;
    last_advanced_at: string;
    ended_at: string | null;
  }>;
  automation_pending: Array<{
    id: string;
    automation_id: string;
    account_id: string;
    account_name: string;
    contact_id: string | null;
    log_id: string | null;
    next_step_position: number;
    branch: string | null;
    status: string;
    run_at: string;
    created_at: string;
  }>;
  webhook_endpoints: Array<{
    id: string;
    account_id: string;
    account_name: string;
    url: string;
    events: string[];
    is_active: boolean;
    failure_count: number;
    last_delivery_at: string | null;
    created_at: string;
  }>;
}

export interface FlowRunDetailResponse {
  flow_run: {
    id: string;
    flow_id: string;
    flow_name: string | null;
    account_id: string;
    contact_id: string | null;
    conversation_id: string | null;
    status: string;
    current_node_key: string | null;
    reprompt_count: number;
    end_reason: string | null;
    vars: Record<string, unknown>;
    started_at: string;
    last_advanced_at: string;
    ended_at: string | null;
  };
  events: Array<{
    id: string;
    flow_run_id: string;
    event_type: string;
    node_key: string | null;
    payload: Record<string, unknown>;
    created_at: string;
  }>;
}

export type CronJobName =
  | 'site-visits'
  | 'social-posts'
  | 'stale-leads'
  | 'weekly-report'
  | 'automations'
  | 'flows';

export interface CronRunResponse {
  job: CronJobName;
  ok: boolean;
  status: number;
  duration_ms: number;
  result: unknown;
}

export interface SupportUsersResponse {
  unlinked_count: number;
  users: Array<{
    user_id: string;
    email: string | null;
    full_name: string | null;
    email_confirmed: boolean;
    last_sign_in_at: string | null;
    created_at: string;
    is_unlinked: boolean;
    account_id: string | null;
    account_name: string | null;
    account_role: string | null;
    is_available: boolean | null;
  }>;
  pending_invitations: Array<{
    id: string;
    account_id: string;
    account_name: string;
    role: string;
    label: string | null;
    created_at: string;
    expires_at: string;
    is_expired: boolean;
  }>;
}

export interface PortalDebuggerResponse {
  account: {
    id: string;
    name: string;
    inbound_email_prefix: string | null;
    capture_email: string | null;
    portal_connections: Record<
      string,
      {
        connected?: boolean;
        connected_at?: string;
        test_lead_received?: boolean;
        last_lead_at?: string;
        key_prefix?: string;
      }
    >;
  };
  api_keys: Array<{
    id: string;
    name: string;
    key_prefix: string;
    scopes: string[];
    last_used_at: string | null;
    expires_at: string | null;
    revoked_at: string | null;
    created_at: string;
  }>;
  routing_rules: Array<{
    id: string;
    account_id: string;
    priority: number;
    condition_type: string;
    condition_value: string;
    action_type: string;
    action_value: string;
    is_active: boolean;
    created_at: string;
  }>;
}

export interface PlatformAdminItem {
  user_id: string | null;
  email: string | null;
  note: string | null;
  created_at: string | null;
  source: 'db' | 'env';
  removable: boolean;
  also_in_env: boolean;
}

export interface PlatformSettingsState {
  id: string;
  ai_provider: 'openai' | 'anthropic' | 'gemini' | null;
  ai_model: string | null;
  ai_auto_reply_enabled: boolean;
  broadcasts_enabled: boolean;
  social_publishing_enabled: boolean;
  maintenance_banner_active: boolean;
  maintenance_banner_message: string | null;
  maintenance_banner_tone: 'info' | 'warning' | 'critical' | null;
  updated_at: string | null;
}

export interface SuperAdminAuditLogItem {
  id: string;
  operator_user_id: string | null;
  operator_email: string | null;
  action: string;
  target_account_id: string | null;
  target_account_name: string | null;
  target_entity: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface BillingPlanConfigItem {
  id: 'starter' | 'growth' | 'pro';
  name: string;
  description: string;
  currency: string;
  monthly_price: number;
  seat_limit: number;
  monthly_ai_tokens: number;
  max_broadcast_recipients: number;
  max_social_accounts: number;
  features: {
    ai_drafts: boolean;
    ai_auto_reply: boolean;
    broadcasts: boolean;
    flows: boolean;
    social_media: boolean;
    api_access: boolean;
  };
  stripe_price_id: string | null;
  effective_stripe_price_id: string | null;
  is_popular: boolean;
  is_visible: boolean;
  sort_order: number;
  updated_at: string | null;
}

export interface BillingTrialConfigState {
  default_trial_days: number;
  default_trial_plan_tier: 'starter' | 'growth' | 'pro';
  trial_expiry_mode: 'days' | 'none';
}

export interface BillingConfigResponse {
  trial: BillingTrialConfigState;
  plans: BillingPlanConfigItem[];
  envStripeFallback: Record<'starter' | 'growth' | 'pro', string | null>;
  fetchedAt: string | null;
}

export interface DataDeletionRequestItem {
  id: string;
  confirmation_code: string;
  platform: string;
  platform_user_id: string;
  status: string;
  affected_accounts: number;
  requested_at: string;
  completed_at: string | null;
}

export type PlatformSecretKeyName =
  | 'gemini_api_key'
  | 'openai_api_key'
  | 'anthropic_api_key'
  | 'openai_embeddings_api_key'
  | 'meta_app_secret'
  | 'meta_leads_verify_token'
  | 'stripe_secret_key'
  | 'stripe_webhook_secret'
  | 'inbound_email_webhook_secret'
  | 'vapid_private_key';

export interface PlatformSecretStatusItem {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  masked: string | null;
}

export interface PlatformConfigView {
  branding: {
    app_name: string;
    app_short_name: string;
    app_domain: string;
    legal_entity: string;
    support_email: string;
    privacy_email: string;
    legal_email: string;
    company_address: string;
    support_phone: string;
    legal_jurisdiction: string;
  };
  effective_branding: {
    appName: string;
    appShortName: string;
    appMonogram: string;
    appDomain: string;
    appSiteUrl: string;
    legalEntity: string;
    supportEmail: string;
    privacyEmail: string;
    legalEmail: string;
    companyAddress: string;
    supportPhone: string;
    legalJurisdiction: string;
  };
  meta_app_id: string;
  meta_es_config_id: string;
  meta_social_config_id: string;
  inbound_email_domain: string;
  vapid_public_key: string;
  stripe_payment_method_types: string;
  allowed_invite_hosts: string;
  whatsapp_templates_dry_run: boolean | null;
  ai_request_timeout_ms: number | null;
  ai_context_message_limit: number | null;
  effective: {
    meta_app_id: string | null;
    meta_es_config_id: string | null;
    meta_social_config_id: string | null;
    inbound_email_domain: string | null;
    vapid_public_key: string | null;
    stripe_payment_method_types: string | null;
    allowed_invite_hosts: string | null;
    whatsapp_templates_dry_run: boolean;
    ai_request_timeout_ms: number;
    ai_context_message_limit: number;
  };
  secrets: Record<PlatformSecretKeyName, PlatformSecretStatusItem>;
  encryption_key_configured: boolean;
  updated_at: string | null;
}
