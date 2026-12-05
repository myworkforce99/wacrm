export type SuperAdminTab =
  'overview' | 'tenants' | 'whatsapp' | 'ai' | 'health';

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
