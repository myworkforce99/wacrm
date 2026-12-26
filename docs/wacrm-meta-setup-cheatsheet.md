# WaCRM x Meta: Setup Cheatsheet

Checked against Meta's developer docs on 31 Oct 2026. Meta renames menus often, so if a label differs slightly, look for the closest match.

## Heads-up before you build

- Part D at the end lists what changes because of the existing WaCRM codebase (AGENT_MASTER_CONTEXT.md).
- Embedded Signup v2 and v3 were deprecated on 15 Oct 2026. Build on **v4**.
- Until you complete Business Verification, App Review and Access Verification, Meta limits you to onboarding **10 new customers per rolling 7 days**. After that the limit rises to 200.
- The payment method is added **after** the popup, in WhatsApp Manager. It is not part of the popup.
- Your server must make three API calls after each signup. They are not automatic on Meta's side.

---

## PART A: Your one-time setup (App Dashboard, developers.facebook.com/apps)

1. **App settings > Basic**: app icon, category, contact email, Privacy Policy URL, Terms of Service URL, data deletion URL. Copy App ID and App Secret to your server's .env.
2. **Use cases**: confirm these are added: WhatsApp ("Connect with customers through WhatsApp"), Instagram ("Manage messaging and content on Instagram"), Pages ("Manage everything on your Page"). Facebook Login for Business must also be present.
3. **Business Verification**: Use cases > Customize (pencil) on the WhatsApp use case > **Tech Provider onboarding** (left menu) > Step 1 > **Start verification**. Meta asks for business name, address, phone, email and website, a way to confirm your connection to the business, and documents if the business isn't found automatically.
4. **App Review**: same Tech Provider onboarding page > Step 2 > **Begin App Review**. You need:
   - Two videos: a message sent from your app and received in WhatsApp, and a message template being created (screen recordings of API Setup cURL and WhatsApp Manager are accepted instead).
   - Advanced access to `whatsapp_business_messaging` and `whatsapp_business_management`.
5. **Instagram and Pages review**: on the Instagram use case dashboard, follow the steps in order: Review > Testing, then Review > Verification, then Review > App Review. Request advanced access for each permission you use (for example pages_show_list, pages_manage_posts, pages_read_engagement, instagram_basic, instagram_content_publish, business_management). Exact permission names vary slightly between Meta pages, so use the names your dashboard lists.
6. **Facebook Login for Business > Settings > Client OAuth settings**: set these to **Yes**: Client OAuth login, Web OAuth login, Enforce HTTPS, Embedded Browser OAuth Login, Use Strict Mode for redirect URIs, Login with the JavaScript SDK. Add your WaCRM domain (HTTPS only) to **Allowed domains** and **Valid OAuth redirect URIs**.
7. **Facebook Login for Business > Configurations**: click **Create from template** and choose **WhatsApp Embedded Signup Configuration With 60 Expiration Token**. Copy the **Configuration ID**. For the social popup, create a second configuration with **Create configuration** and select only the Pages and Instagram permissions you need.
8. **Webhooks**: set your callback URL (for example https://crm.yourdomain.com/api/whatsapp/webhook). Subscribe to **account_update** and **messages**.
9. **Publish** (left menu) > review requirements > **Publish**.

Optional: App Dashboard > WhatsApp > **Embedded Signup Builder** generates test code. Meta says it is available only for Business-type apps.

---

## PART B: Customer WhatsApp flow

**In WaCRM**: Settings > WhatsApp > **Connect WhatsApp**. The button runs FB.login with your WhatsApp configuration ID and response_type "code".

**In the Meta popup** the customer will:

1. Log in with Facebook or Meta Business credentials.
2. Accept the terms of service.
3. Grant your app access to their WhatsApp assets.
4. Select or create a business portfolio.
5. Select or create a WhatsApp account.
6. Enter and verify their phone number (OTP) and enter a display name.
7. Click **Finish**.

Customers already using the WhatsApp Business app on their phone can keep it, but you must enable the coexistence option in the flow. The number must not already be active on the WhatsApp Business API.

**Your server must act within 30 seconds** (the exchange code expires). The popup returns `waba_id`, `phone_number_id`, `business_id` and a code.

1. `GET https://graph.facebook.com/v26.0/oauth/access_token?client_id=APP_ID&client_secret=APP_SECRET&code=CODE` returns the customer's business token.
2. `POST https://graph.facebook.com/v26.0/WABA_ID/subscribed_apps` with `Authorization: Bearer BUSINESS_TOKEN`.
3. `POST https://graph.facebook.com/v26.0/PHONE_NUMBER_ID/register` with body `{"messaging_product":"whatsapp","pin":"6-digit PIN"}`.
4. Encrypt and store the token, waba_id, phone_number_id and business_id for that customer.

Do all of these calls from the server, never from the browser.

**Customer, last step**: business.facebook.com/wa/manage/home > **WhatsApp Manager > Overview > Add payment method**. Messaging works only after this.

---

## PART C: Customer Instagram and Facebook flow

1. Customer links their Instagram professional account to their Facebook Page (Meta Business Suite).
2. In WaCRM: Social Media > **Connect Facebook / Connect Instagram**. The button runs FB.login with the social configuration ID.
3. In the popup the customer picks their Page and Instagram account and approves the permissions.
4. Your server exchanges the returned code for a token, then encrypts and stores it.

Note: I have not verified the exact screens for the social configuration, so test it with an account that has no role on your app.

---

## PART D: Aligning with the existing WaCRM codebase

Source: AGENT_MASTER_CONTEXT.md. I have not seen the code itself, only this description of it.

### Already matches this cheatsheet

- One Meta app serving many customer accounts, each with its own WABA, routed by `phone_number_id` (Setup A in docs/multi-waba.md).
- Webhook at `/api/whatsapp/webhook`: GET checks `hub.verify_token`, POST checks `x-hub-signature-256` with `META_APP_SECRET`.
- Social connect and callback routes under `/api/social/`, with tokens encrypted by `ENCRYPTION_KEY`.

### Implemented in WaCRM (Migration 135)

1. **WhatsApp Embedded Signup v4 is implemented.**
   - A primary "Connect WhatsApp" button runs `FB.login` with `NEXT_PUBLIC_META_ES_CONFIG_ID`.
   - Server route `POST /api/whatsapp/embedded-signup` handles the three calls: token exchange, `subscribed_apps`, and `register` (with auto-generated encrypted 2FA PIN).
   - Reuses existing test-connection logic as the health check.
   - Preserves the manual credentials form collapsed behind a Base UI `<Accordion>` as fallback.
2. **Database.** Added migration `135_whatsapp_embedded_signup.sql` with `onboarding_method`, `business_id`, `webhook_subscribed_at`, `embedded_signup_completed_at`, and `pin_enc` on `whatsapp_config`. `SCHEMA_REFERENCE.md` and `verify-schema.sql` are updated.
3. **Roles.** WhatsApp connect is gated by `canEditSettings(role)` and social connect by `canConnectSocialAccount(role)`.
4. **i18n.** All labels, error states, and checklist strings have 100% parity across `en.json`, `es.json`, `ko.json`, and `pt.json`.
5. **Social login.** `/api/social/connect` supports `NEXT_PUBLIC_META_SOCIAL_CONFIG_ID` (falling back to `scope`).
6. **Webhook subscriptions.** `/api/whatsapp/webhook` safely handles `account_update` and non-messaging events with HTTP 200 without throwing.
7. **Graph API versions.** Centralized to `v21.0` across WhatsApp and Social via `src/lib/meta/constants.ts` (`META_WHATSAPP_GRAPH_VERSION` and `META_SOCIAL_GRAPH_VERSION`).
8. **Portal Lead Webhook.** Portal leads (including Meta Lead Ads) are captured via `/api/portal/webhook` through `MetaLeadAdsPayloadSchema`.
9. **Templates.** Approved templates are required outside the 24-hour customer window.
10. **Setup B** (several Meta apps, comma-separated `META_APP_SECRET`) remains supported.
