-- ============================================================
-- 135_whatsapp_embedded_signup.sql
-- Embedded Signup v4 support for whatsapp_config:
-- - onboarding_method: distinguishes 'manual' vs 'embedded_signup'
-- - business_id: Meta Business Portfolio / Business Manager ID
-- - webhook_subscribed_at: timestamp when WABA was subscribed to app
-- - embedded_signup_completed_at: timestamp when flow completed
-- ============================================================

ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS onboarding_method TEXT DEFAULT 'manual' CHECK (onboarding_method IN ('manual', 'embedded_signup')),
  ADD COLUMN IF NOT EXISTS business_id TEXT,
  ADD COLUMN IF NOT EXISTS webhook_subscribed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS embedded_signup_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pin_enc TEXT;

COMMENT ON COLUMN whatsapp_config.onboarding_method IS 'Method used to connect WhatsApp: manual or embedded_signup (Meta Embedded Signup v4).';
COMMENT ON COLUMN whatsapp_config.business_id IS 'Meta Business Account / Portfolio ID resolved during Embedded Signup.';
COMMENT ON COLUMN whatsapp_config.webhook_subscribed_at IS 'Timestamp when the WABA was subscribed to our Meta app for webhooks.';
COMMENT ON COLUMN whatsapp_config.embedded_signup_completed_at IS 'Timestamp when Embedded Signup exchange, subscription, and registration succeeded.';
COMMENT ON COLUMN whatsapp_config.pin_enc IS 'Encrypted 6-digit Cloud API 2FA PIN (AES-256-GCM).';
