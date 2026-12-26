# WaCRM: Embedded Signup + Social Login Alignment (Agent Task List)

> **HOW TO USE:** Attach this file together with `AGENT_MASTER_CONTEXT.md` and `wacrm-meta-setup-cheatsheet.md`. The master context file is the authority on conventions. If anything here conflicts with it, follow the master context and flag the conflict.
>
> **GOAL:** Let a new customer connect WhatsApp by clicking **Connect WhatsApp** (Meta Embedded Signup v4) instead of pasting a Phone Number ID, WABA ID and system user token. Keep the manual form as a fallback. Make the social login and Graph API versions consistent with the cheatsheet.
>
> **Meta references to re-read before coding (they change often):**
>
> - https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation
> - https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider
>
> Embedded Signup v2 and v3 were deprecated on 15 Oct 2026. Use **v4 only**.

---

## 0. RULES FOR THIS WORK (from the master context)

- No `@radix-ui/*` imports. Use the wrappers in `src/components/ui/`, and read the target file for prop signatures.
- No `window.location.href` for internal routing. Use `useRouter().push()`.
- React 19 effect rule: never call synchronous `setState` in `useEffect`. Defer with `setTimeout(() => { void fn(); }, 0)` and clean up.
- Zero hardcoded colors. Use the CSS variables and Tailwind tokens from `globals.css`.
- Zero hardcoded English in JSX. Add every string to `messages/en.json`, `es.json`, `ko.json` and `pt.json` with identical keys and identical ICU placeholders.
- Never compare role strings inline. Use `canEditSettings(role)` and `canConnectSocialAccount(role)` from `src/lib/auth/roles.ts`.
- Service-role queries must filter by `account_id` explicitly.
- Never edit migrations `001` to `133`. New migration starts at `134_*.sql`. Update `docs/agent/SCHEMA_REFERENCE.md` and run `supabase/ci/verify-schema.sql`.
- Never loosen or delete an RLS policy.
- Protected files: do not touch `src/middleware.ts`, `src/lib/rate-limit.ts` or the `AGENTS.md` framework block. Only add predicates to `roles.ts`, never rewrite it.
- Encrypt every Meta token with the existing `encryption.ts` helpers. Never log tokens, codes or secrets, and never return them in API responses.
- Do not call Meta endpoints for sending messages directly. Keep using `sendMessage()`.
- Do not start any task by writing code. Do Task 1 first and report findings.

---

## HUMAN PREREQUISITES (the agent cannot do these)

These are done in the Meta dashboard by the project owner. Code can be built and tested with a sandbox before they finish, but real customers need them.

- Business Verification, App Review (Advanced access) and Tech Provider onboarding.
- Facebook Login for Business: Client OAuth settings, allowed domain and redirect URIs.
- Create the Embedded Signup **Configuration ID** (template: WhatsApp Embedded Signup Configuration With 60 Expiration Token) and a second configuration for Pages and Instagram.
- Add env vars: `NEXT_PUBLIC_META_APP_ID`, `NEXT_PUBLIC_META_ES_CONFIG_ID`, `NEXT_PUBLIC_META_SOCIAL_CONFIG_ID` (existing `META_APP_ID`, `META_APP_SECRET`, `ENCRYPTION_KEY` stay).
- For testing without real customers: App Dashboard > WhatsApp > Quickstart > Testing Integrations > Claim sandbox account. The sandbox number cannot send or receive real messages.

---

## TASK 1: Discovery (read-only, report before coding)

Inspect and summarize, with file paths:

1. `whatsapp_config` columns, constraints and RLS (search migrations and `SCHEMA_REFERENCE.md`). Which of waba_id, phone_number_id, business_id, token and webhook-subscription state already exist?
2. The Settings > WhatsApp page and its API route(s), including the test-connection route and what it calls on Meta.
3. `src/lib/whatsapp/meta-api.ts` and `src/lib/social/meta-api.ts`: every Graph API version string, and where each is used.
4. `src/app/api/whatsapp/webhook`: how GET verify and POST signature validation work, which event types are handled, and what happens to unknown events.
5. `src/app/api/social/*`: how the OAuth URL is built (does it send `scope` or `config_id`?), how the code is exchanged, and how tokens and `token_expires_at` are stored.
6. Existing tests covering the above.

**Done when:** you have posted a short findings report and listed any assumption in this file that turned out wrong.

---

## TASK 2: Central Graph API version constant

- Create one exported constant for the Graph version used by WhatsApp and one for social (or one shared constant if both can safely use the same version). Replace every hardcoded `v21.0` and `v22.0` string.
- Do not change behavior beyond the version string. If you recommend upgrading the version, make that a separate, clearly labeled change and note that Meta endpoint behavior can differ between versions.
- Background: one developer writeup quoting Meta's changelog says v21.0 is available until 21 Jan 2027 and v22.0 until 20 May 2027. Verify on Meta's changelog before choosing.

**Done when:** no raw version strings remain outside the constants, and the existing tests pass.

---

## TASK 3: Migration `134_whatsapp_embedded_signup.sql`

Only add what Task 1 shows is missing. Suggested nullable columns on `whatsapp_config`:

- `onboarding_method text` (values `'manual'` or `'embedded_signup'`, default `'manual'`)
- `business_id text`
- `webhook_subscribed_at timestamptz`
- `embedded_signup_completed_at timestamptz`

Rules: nullable or defaulted so existing rows keep working, no policy changes, no data rewrites. Update `SCHEMA_REFERENCE.md` and `src/types/index.ts`. Run `verify-schema.sql`.

**Done when:** migration applies cleanly on a copy of the schema and types match.

---

## TASK 4: Server route `POST /api/whatsapp/embedded-signup`

Input (validated): `code`, `waba_id`, `phone_number_id`, `business_id`, and a PIN decision (see below).

Auth and access: logged-in user, `canEditSettings(role)`, account resolved from the session. Filter every write by that `account_id`. Apply the existing rate limiter pattern.

Steps, in order (the code expires after about 30 seconds, so do step 1 first):

1. Exchange the code for a business token: `GET /oauth/access_token` with the app ID, app secret and code.
2. Subscribe the customer's WABA to your app: `POST /{WABA_ID}/subscribed_apps` with the business token.
3. Register the number for Cloud API: `POST /{PHONE_NUMBER_ID}/register` with `messaging_product: "whatsapp"` and a 6-digit PIN.
4. Encrypt and save the token and IDs into `whatsapp_config` for this account (set `onboarding_method = 'embedded_signup'`, `webhook_subscribed_at`, `embedded_signup_completed_at`).
5. Run the existing test-connection logic and return `{ success, steps }` with a status per step. Never return the token.

Requirements:

- Idempotent: running it twice for the same account must not create duplicate rows or fail on "already registered". Treat Meta's already-registered response as success for step 3.
- If a step fails, report which step failed and leave previous completed steps recorded so a retry can resume.
- Do not allow one account to overwrite another account's number: check that `phone_number_id` is not already used by a different account.
- **Decision for the owner (ask before building):** for the 6-digit PIN, either generate one server-side and store it encrypted, or ask the customer for one in the UI. Default recommendation: generate and store encrypted.
- Use the Graph version constants from Task 2.

**Done when:** unit tests cover success, each step failing, retry/resume, duplicate `phone_number_id`, wrong role, and missing fields. Mock all Meta calls.

---

## TASK 5: Settings > WhatsApp UI

- Add a **Connect WhatsApp** button, visible only when `canEditSettings(role)` is true. Viewers and agents see read-only state.
- Load the Facebook JS SDK once. Call `FB.login` with the Embedded Signup configuration ID (`NEXT_PUBLIC_META_ES_CONFIG_ID`), `response_type: 'code'`, and `override_default_response_type: true`, as Meta's implementation page describes.
- Listen for Meta's session message event to get `waba_id`, `phone_number_id` and `business_id`, combine with the returned code, then call the Task 4 route. Re-read Meta's implementation page for the exact event shape and origin check, and verify the message origin before trusting it.
- Show progress for the three server steps and a clear error state with a retry button.
- After success, show a checklist item: **Add a payment method** with the path _WhatsApp Manager > Overview > Add payment method_. Messaging will not work until the customer does this.
- Keep the existing manual credentials form behind a collapsed "Advanced: connect manually" section.
- Follow i18n, design-token, mobile (`< 768px`, 44px touch targets) and React 19 rules from the master context.

**Done when:** renders correctly at all six viewports, strings exist in all 4 locales, the i18n test passes, and the button is hidden for non-admin roles.

---

## TASK 6: Webhook handling

- Confirm the Meta dashboard webhook is subscribed to `messages` and `account_update`.
- Make the POST handler return 200 for `account_update` and any other event types it does not process, without throwing. Log only non-sensitive fields.
- Do not change the GET verify-token handshake or the signature validation.

**Done when:** tests prove an `account_update` payload returns 200 and creates no messages or contacts.

---

## TASK 7: Social login check

- From Task 1 findings, determine whether the connect route sends `scope` or `config_id`. The app uses Facebook Login for Business, which takes permissions from the configuration. If the route sends only `scope`, add support for `NEXT_PUBLIC_META_SOCIAL_CONFIG_ID`.
- Do not rewrite the working redirect flow. Make the smallest change that works.
- Keep `canConnectSocialAccount(role)` gating and token encryption.

**Done when:** the connect URL uses the configuration ID, the callback still stores encrypted tokens, and tests pass.

---

## TASK 8 (optional, later): Starter templates for new accounts

After a successful signup, submit a small set of templates from `broadcast_templates` to the customer's WABA through the existing templates route. Templates need Meta approval, so show their status in the UI and tell customers that outside the 24-hour window only approved templates can be sent. Do this only after Tasks 1 to 7 are merged.

---

## MANUAL QA CHECKLIST

1. With a sandbox account: click Connect WhatsApp as an owner, complete the popup, and confirm `whatsapp_config` is populated and the test connection passes.
2. Repeat the click and confirm no duplicates and no errors.
3. Log in as an agent and a viewer: the button must be hidden or disabled.
4. Send a test inbound message and confirm it appears in `/inbox` for the right account.
5. Connect Facebook and Instagram from a Facebook account that has no role on the Meta app.
6. Confirm no token, code or secret appears in browser network responses or server logs.

---

## DEFINITION OF DONE (run all, all must pass)

```bash
npm run typecheck
npm run lint
npm run format:check
npx vitest run src/i18n/messages.test.ts
npm run test
```

Also confirm `verify-schema.sql` passes after migration 135. Open one PR per task, keep each PR small, and flag any protected file you had to touch.
