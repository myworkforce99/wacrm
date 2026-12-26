-- ============================================================
-- 144_social_oauth_pending_selections.sql
--
-- Server-side temporary store for multi-page Meta OAuth candidate lists
-- during `/api/social/callback` -> `/api/social/select-page`. Replaces
-- storing full page arrays + access tokens inside a 4 KB browser cookie,
-- preventing silent cookie drops when users manage 5+ Facebook/IG Pages.
--
-- Service-role managed (RLS enabled with zero tenant policies).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.social_oauth_pending_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload_enc TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_oauth_pending_selections_expires_at
  ON public.social_oauth_pending_selections(expires_at);

ALTER TABLE public.social_oauth_pending_selections ENABLE ROW LEVEL SECURITY;

