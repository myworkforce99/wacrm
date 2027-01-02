# WaCRM: Real Estate Business Onboarding & WhatsApp Cloud API Setup Guide

> **Target Audience:** Real Estate Business Owners, Sales Directors, CRM Administrators, and Technical Integration Engineers.  
> **Scope:** Complete end-to-end production onboarding for Indian and global real estate businesses onto **WaCRM**, covering both greenfield businesses (zero Meta footprint) and established businesses migrating from WhatsApp Business App or third-party BSPs (WATI, Interakt, AiSensy, Gallabox, Twilio).

---

## 1. Executive Summary & Architecture Overview

**WaCRM** is a multi-tenant, WhatsApp-first B2B Real Estate CRM designed to handle the entire property sales lifecycle—from initial portal lead ingestion (99acres, MagicBricks, Housing.com, Meta Ads) to automated WhatsApp qualification, brochure delivery, site visit scheduling, deal negotiation, and closing.

### How WaCRM Connects to WhatsApp

WaCRM integrates directly with the **Meta WhatsApp Cloud API (v21.0+)**, bypassing costly intermediary Business Solution Providers (BSPs). This provides lower latency, direct Meta billing, full template autonomy, and native interactive message features.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          META INFRASTRUCTURE                                │
│                                                                             │
│   Meta Business Portfolio ───▶ Meta Developer App ───▶ WhatsApp Cloud API   │
│   (Identity & Verification)    (Webhook & Secrets)     (Numbers & WABA)     │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                         Bidirectional Webhook & REST API
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│                            WACRM INSTANCE                                   │
│                                                                             │
│   Deployment Level (Host / Server):                                         │
│   ├── META_APP_SECRET     ── Validates HMAC-SHA256 signature on webhooks    │
│   ├── META_APP_ID         ── Handles app-scoped template media uploads       │
│   └── ENCRYPTION_KEY      ── AES-256-GCM encryption for stored tokens       │
│                                                                             │
│   Account Level (Per Real Estate Business / Tenant in Settings):            │
│   ├── Phone Number ID     ── Unique numeric ID for the business number      │
│   ├── WABA ID             ── WhatsApp Business Account identifier           │
│   ├── Permanent Token     ── Non-expiring System User Access Token          │
│   ├── Webhook Verify Token── Secret handshake string for GET challenge      │
│   └── 2-Step PIN          ── 6-digit registration PIN with Cloud API        │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                     Real-Time CRM Engine & Automations
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│                      REAL ESTATE OPERATING ENGINE                           │
│                                                                             │
│   ├── Shared Inbox (/inbox)       ├── Property Inventory & RERA (/properties)│
│   ├── Automated Qualifier Flow    ├── Site Visits Logistics (/site-visits)  │
│   ├── 5-Stage RE Pipeline         ├── Portal Ingestion (99acres/Housing)    │
│   └── WhatsApp Brochure Dispatch  ├── Multi-Agent Team Routing (/team)      │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Onboarding Decision Matrix & Roles

Before initiating setup, identify which track describes the real estate business:

```mermaid
graph TD
    Start([Real Estate Business Onboarding]) --> CheckMeta{Does the business have an existing Meta Business Manager?}
    CheckMeta -- No --> TrackA[Track 1: Greenfield Setup - Zero to Cloud API]
    CheckMeta -- Yes --> CheckWA{How is the WhatsApp number currently used?}
    CheckWA -- Mobile App --> TrackB1[Track 2A: Migrating from WhatsApp Business Mobile App]
    CheckWA -- Third-Party BSP --> TrackB2[Track 2B: Migrating from BSP WATI, Interakt, AiSensy, etc.]
    CheckWA -- Direct Cloud API --> TrackB3[Track 2C: Existing Direct Cloud API - Credential Retrieval]
```

### Responsibility Split: Client vs Developer

| Area / Task               | Real Estate Business Owner / Manager                                  | Technical Engineer / Developer                           |
| :------------------------ | :-------------------------------------------------------------------- | :------------------------------------------------------- |
| **Business Verification** | Provide GST, incorporation certificate, utility bills, business email | Review document compliance against Meta guidelines       |
| **SIM / Phone Number**    | Provide clean SIM card, maintain active voice/SMS reception for OTP   | Validate format and deregistration status                |
| **Meta Developer App**    | Grant admin access to Meta Business Portfolio                         | Create Developer App, configure WhatsApp product         |
| **System User & Token**   | Authorize creation of Admin System User                               | Generate permanent token with correct scopes             |
| **Webhook & Server Env**  | Provide custom domain name                                            | Set `META_APP_SECRET`, `ENCRYPTION_KEY`, and webhook URL |
| **WaCRM Connection**      | Access `Settings → WhatsApp connection`                               | Supervise handshake verification & diagnostics           |
| **Templates & Inventory** | Provide project brochures, pricing sheets, RERA IDs                   | Seed broadcast templates and property listings           |

---

## 3. Prerequisites Checklist

Ensure the following items are assembled before beginning:

### 1. Business Legal Identity Documents (India / Global)

- **Official Registered Business Name:** Must match the legal paperwork exactly.
- **Physical Address & Phone Number Proof:**
  - India: GST Registration Certificate (Form GST REG-06), Certificate of Incorporation (CIN / MCA), MSME / Udyam Certificate, or Shop & Establishment License.
  - Global: Articles of Incorporation, Business License, or Tax Registration Certificate.
  - Utility Bill: Electricity or telephone bill under the business name and address (issued within the last 90 days).
- **Official Domain & Email:** A live corporate website (e.g., `https://greenwoodrealty.com`) and matching email address (e.g., `sales@greenwoodrealty.com`). Free webmail addresses (`@gmail.com`, `@yahoo.com`) are frequently rejected during Meta Business Verification.

### 2. WhatsApp Phone Number Requirements

- **Hardware/SIM Access:** A physical SIM card, eSIM, or virtual landline capable of receiving an SMS or automated voice phone call for a one-time OTP.
- **Deregistration Requirement:** Meta prohibits a phone number from being simultaneously active on the WhatsApp mobile app (personal or business) and the WhatsApp Cloud API.
  - If using an existing WhatsApp Business app number, you must delete the account within the mobile app before connecting to Cloud API (see [Track 2A](#track-2a-migrating-from-whatsapp-business-mobile-app)).
  - Existing customer contacts or chat histories will not transfer to the API automatically. Perform a local chat export beforehand if history is needed.

---

## 4. Track 1: Greenfield Setup (Zero Meta Footprint)

Follow this step-by-step path if the real estate firm has never created a Meta Business Account or Meta Developer App.

```
Step 1: Personal FB Login ──▶ Step 2: Meta Business Portfolio ──▶ Step 3: Meta Business Verification
                                                                            │
Step 6: Set 2-Step PIN    ◀── Step 5: Add Phone to Cloud API   ◀── Step 4: Create Developer App
```

### Step 1: Personal Facebook Account Check

Meta requires a human administrator to own business assets.

1. The business owner or designated manager must log in to their personal Facebook account at [facebook.com](https://www.facebook.com).
2. Ensure the personal account has **Two-Factor Authentication (2FA)** enabled in Account Settings. Meta requires 2FA for all business managers.

### Step 2: Create a Meta Business Portfolio

1. Navigate to [business.facebook.com/overview](https://business.facebook.com/overview).
2. Click **Create Account**.
3. Fill in the required details:
   - **Business and account name:** Enter the legal or trading name of your real estate agency/builder (e.g., _Skyline Developers LLP_).
   - **Your name:** First and last name of the administrator.
   - **Business email:** Use a company domain email (e.g., *admin@skylinedevelopers.com*).
4. Click **Submit**. Open your inbox and confirm the verification email sent by Meta.

### Step 3: Complete Meta Business Verification

_Verification unlocks higher messaging tiers (10,000 to unlimited messages/day) and allows display name approval._

1. Go to **Meta Business Settings** at [business.facebook.com/settings](https://business.facebook.com/settings).
2. In the left navigation, open **Security Centre**.
3. In the "Business verification" section, click **Start verification**.
4. Enter the legal business details:
   - Legal Business Name
   - Registered Address
   - Official Phone Number & Website URL
5. Upload supporting documents:
   - Legal name proof: GST Registration Certificate or Certificate of Incorporation.
   - Address proof: Utility bill or bank statement showing the identical address.
6. Select verification delivery method: Choose **Domain verification** (via DNS TXT record) or **Email OTP** to the corporate domain email.
7. Verification review typically takes between 2 hours and 3 business days.

### Step 4: Create a Meta Developer Account and App

1. Go to the [Meta for Developers Portal](https://developers.facebook.com).
2. Click **Get Started** / **Log In** and register as a developer.
3. Once in the dashboard, click **My Apps** → **Create App**.
4. When asked "What do you want your app to do?", select **Other** → Click **Next**.
5. Select **Business** as the App Type → Click **Next**.
6. Provide app details:
   - **App Name:** Enter a descriptive identifier (e.g., `Skyline CRM WhatsApp Engine`).
   - **App Contact Email:** The technical administrator's email.
   - **Business Portfolio:** Select the Business Portfolio created in Step 2.
7. Click **Create App** and complete the security check.

### Step 5: Add the WhatsApp Product & Register the Real Estate Phone Number

1. From the App Dashboard, locate **WhatsApp** under "Add products to your app" and click **Set up**.
2. In the left navigation, navigate to **WhatsApp** → **API Setup**.
3. Scroll down to **Step 2: Add a phone number** and click **Add phone number**.
4. Fill in the Real Estate Business Profile:
   - **WhatsApp Business Display Name:** E.g., `Skyline Realty`. _(Must adhere to Meta display name guidelines: must have clear affiliation with the business, no excessive punctuation, no generic terms)._
   - **Category:** Select `Real Estate`.
   - **Business Description:** E.g., `Premium Residential & Commercial Properties in South Bangalore. RERA certified.`
   - **Timezone:** Select your operating timezone (e.g., `Asia/Kolkata GMT+05:30`).
5. Click **Next**.
6. Enter the Phone Number: Select country code (e.g., India `+91`) and type the phone number.
7. Select verification method: **Text Message (SMS)** or **Phone Call**.
8. Enter the 6-digit verification code received on the device and click **Verify**.

### Step 6: Set the Two-Step Verification 6-Digit PIN

> [!IMPORTANT]
> A 6-digit Two-Step Verification PIN is required by Meta Cloud API to register your number for webhook routing (`POST /{phone_number_id}/register`). Missing or wrong PINs prevent inbound messages from arriving.

1. Open [WhatsApp Manager](https://business.facebook.com/wa/manage/).
2. In the left sidebar, click **Account tools** (three horizontal lines or tool icon) → **Phone numbers**.
3. Locate your newly verified phone number in the table.
4. Under the **Settings** or **Actions** column, click the **Two-step verification** shield icon (or gear icon).
5. Enter a memorable **6-digit numeric PIN** (e.g., `482910`).
6. Confirm the PIN and click **Save**.
7. Keep this 6-digit PIN ready; it will be entered directly into WaCRM during final setup.

---

## 5. Track 2: Migrating Existing WhatsApp Numbers

### Track 2A: Migrating from WhatsApp Business Mobile App

If the real estate sales team currently responds to customer inquiries on a physical phone via the standard WhatsApp Business mobile app:

```
[Phone App: Backup Chats] ──▶ [Phone App: Delete Account] ──▶ [Wait 5 Mins] ──▶ [Meta Cloud API: Add Number]
```

1. **Export Chat History (Optional):**
   - In WhatsApp Business on your phone, open essential client chats → More options (three dots) → **More** → **Export chat**.
   - Cloud API does not ingest previous chat histories from mobile devices.
2. **Delete Account from the Mobile App:**
   - In the WhatsApp Business app, go to **Settings** → **Account** → **Delete my account**.
   - Select your country code, enter the phone number, and tap **Delete My Account**.
   - Confirm deletion.
   > [!WARNING]
   > Do **NOT** simply uninstall the application. You must explicitly tap **Delete my account** inside the app settings. This deregisters the phone number from WhatsApp's consumer/SMB mobile infrastructure and frees it up for the Cloud API. Your telecom carrier cellular service and physical SIM remain active.
3. **Wait 5 Minutes:** Allow Meta's global routing tables to propagate the deregistration.
4. **Add to Meta Developer App:** Follow [Step 5 in Track 1](#step-5-add-the-whatsapp-product--register-the-real-estate-phone-number) to add the number to your Meta Developer App and complete the SMS/Voice verification.
5. **Set Two-Step PIN:** Follow [Step 6 in Track 1](#step-6-set-the-two-step-verification-6-digit-pin) to set the 6-digit PIN.

### Track 2B: Migrating from a Third-Party BSP (WATI, Interakt, AiSensy, Gallabox, Twilio)

If the number is already on WhatsApp Business API through another BSP:

1. **Verify WABA Ownership:**
   - Confirm whether the WhatsApp Business Account (WABA) is owned directly by your Meta Business Portfolio or by the BSP.
   - If owned by the BSP, request the BSP support team to release the phone number or initiate a 2-way WABA transfer.
2. **Disable Two-Step Verification on the Old Provider:**
   - Log into the previous BSP platform or WhatsApp Manager and disable 2-step verification for that phone number.
3. **Migrate or Re-register:**
   - If keeping the same WABA: Generate a new System User access token directly in your Meta Business Portfolio (see [Section 6](#6-system-user--permanent-access-token-generation)).
   - If transferring to a new WABA: Open WhatsApp Manager → Phone numbers → Add phone number. Enter the number. Meta will recognize it as an existing Cloud API number and send an OTP to verify migration.
4. **Reset Two-Step PIN in WhatsApp Manager:**
   - Once the number appears in your target WABA, assign a fresh 6-digit PIN under WhatsApp Manager → Phone numbers → Two-step verification.

---

## 6. System User & Permanent Access Token Generation

> [!CAUTION]
> **Never use the temporary access token** generated on the Meta Developer "API Setup" screen for production. Temporary tokens expire after **24 hours**, which triggers **Meta Error 190 (Session expired)** and completely halts your sales communications. Production deployments must use a **Permanent System User Token**.

```
Meta Business Settings ──▶ System Users ──▶ Add Admin User ──▶ Assign WABA Asset ──▶ Generate Token (Never Expires)
```

### Detailed Step-by-Step Instructions:

1. Navigate to **Meta Business Settings**: [business.facebook.com/settings](https://business.facebook.com/settings).
2. Under the **Users** section in the left sidebar, click **System users**.
3. Click **Add** (or **Create System User**).
4. Provide system user configuration:
   - **System user name:** E.g., `wacrm-production-user`.
   - **System user role:** Select **Admin** _(Required for webhook subscriptions and template asset management)_.
5. Click **Create system user**.
6. **Assign WABA Asset to the System User:**
   - Select the newly created system user in the list.
   - Click **Add Assets**.
   - In the modal, select **WhatsApp Accounts** under the asset type.
   - Select your real estate WABA (e.g., `Skyline Developers WABA`).
   - In the permissions list on the right, toggle **Full control (Manage WhatsApp Account)** to ON.
   - Click **Save Changes**.
7. **Generate the Permanent Access Token:**
   - With the system user selected, click **Generate new token**.
   - In the dropdown, select the Meta App you created in Step 4 (e.g., `Skyline CRM WhatsApp Engine`).
   - Under **Token expiration**, select **Never**.
   - Under **Available permissions**, search for and select the following two required scopes:
     - `whatsapp_business_management` _(Enables reading WABA properties, managing templates, and checking subscription status)_
     - `whatsapp_business_messaging` _(Enables sending and receiving WhatsApp messages, media, and interactive payloads)_
8. Click **Generate Token**.
9. **Copy and Store Securely:**
   - A long alphanumeric string starting with `EAA...` will appear.
   - Copy this token immediately and paste it into a secure password manager. Meta will never display this token again.

---

## 7. Locating Required Numeric IDs

WaCRM performs strict decimal string validation (`/^\d+$/`) on all IDs. Entering alphanumeric strings, phone numbers with `+`, or app names will be rejected immediately.

| Field                                   | Where to Find in Meta Console                                                           | Example Format              | Common Mistakes to Avoid                                                                         |
| :-------------------------------------- | :-------------------------------------------------------------------------------------- | :-------------------------- | :----------------------------------------------------------------------------------------------- |
| **Phone Number ID**                     | Developers Portal → App → **WhatsApp** → **API Setup** → "Phone number ID"              | `939656362572111`           | ❌ Do NOT paste the telephone number (e.g. `+9198765...`). Must be the Meta internal numeric ID. |
| **WhatsApp Business Account (WABA) ID** | Developers Portal → App → **WhatsApp** → **API Setup** → "WhatsApp Business Account ID" | `2111247669610431`          | ❌ Do NOT paste the Meta App ID or Business Portfolio ID.                                        |
| **Permanent Access Token**              | Business Settings → System Users → Generated Token                                      | `EAAB...` (200+ characters) | ❌ Do NOT use the 24h temporary token from the API Setup screen.                                 |
| **Two-Step Verification PIN**           | WhatsApp Manager → Phone numbers → Two-step verification                                | `482910` (6 digits)         | ❌ Do NOT guess. Wrong guesses lock attempts after 5 tries (Code 133008).                        |
| **Meta App ID**                         | Developers Portal → App Settings → **Basic** → "App ID"                                 | `158293049281729`           | Deployment-level variable in `.env.local`.                                                       |
| **Meta App Secret**                     | Developers Portal → App Settings → **Basic** → "App Secret" (Click Show)                | `a8f3b9c02d1e...` (32 hex)  | Deployment-level variable in `.env.local`.                                                       |

---

## 8. Webhook & Callback URL Configuration

The webhook allows Meta to push inbound customer messages, delivery telemetry (sent, delivered, read), button taps, and template approvals to WaCRM in real time.

```
Customer sends message ──▶ Meta Graph API ──▶ Inbound POST: /api/whatsapp/webhook ──▶ WaCRM Shared Inbox
```

### 1. Webhook Endpoint Specification

- **Callback URL:** `https://<YOUR-CRM-DOMAIN>/api/whatsapp/webhook`  
  _(Example: `https://crm.skylinedevelopers.com/api/whatsapp/webhook`)_
  > [!NOTE]
  > Meta requires an **HTTPS** URL with a valid, publicly trusted SSL/TLS certificate. Plain HTTP or self-signed certificates will be rejected by Meta. For local developer testing, use a tunneling tool such as ngrok (e.g., `https://xyz.ngrok-free.dev/api/whatsapp/webhook`).

### 2. Choose a Webhook Verify Token

Create an arbitrary, high-entropy secret string (e.g., `Skyline_WaCRM_Verify_2026_xK9`).

- This exact string will be saved in both:
  1. Meta Developer App Webhook settings.
  2. WaCRM dashboard under `Settings → WhatsApp connection` (Verify Token field).

### 3. Configure Webhook in Meta Developer Portal

1. In the Meta Developers App dashboard, open the left sidebar: **WhatsApp** → **Configuration**.
2. Under the **Webhook** section, click **Edit**.
3. Fill in the modal:
   - **Callback URL:** `https://<YOUR-CRM-DOMAIN>/api/whatsapp/webhook`
   - **Verify Token:** Enter your secret verify token string.
4. Click **Verify and Save**.
   - Meta will immediately execute a `GET` request to your callback URL with `hub.mode=subscribe` and `hub.challenge`.
   - WaCRM will decrypt your stored verify token, compare it in constant time, and return the challenge with HTTP 200.
5. **Subscribe to Webhook Fields:**
   - Under **Webhook fields**, click **Manage**.
   - Find the **`messages`** row and click **Subscribe**.
   - _(Optional but recommended)_ Subscribe to **`message_template_status_update`** to receive real-time notifications when Meta approves or rejects real estate brochures and broadcast templates.
   - Click **Done**.

### 4. Deployment-Wide Server Environment Variables

Ensure the following variables are active in your production host environment (`.env.local` or container environment):

```bash
# Meta App Secret (found in Meta Developers -> App Settings -> Basic)
# Required to verify HMAC-SHA256 signature on every inbound webhook POST
META_APP_SECRET="a8f3b9c02d1e4f5a6b7c8d9e0f1a2b3c"

# Meta App ID (found in Meta Developers -> App Settings -> Basic)
# Required for app-scoped image template header uploads
META_APP_ID="158293049281729"

# 64-character hex key (32 bytes) for AES-256-GCM encryption of stored tokens
ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

# Canonical production URL of your WaCRM deployment
NEXT_PUBLIC_SITE_URL="https://crm.skylinedevelopers.com"
```

> [!TIP]
> **Multi-Agency / Multi-WABA Deployments:**  
> If one WaCRM deployment hosts multiple real estate clients who each own their own Meta App, list their app secrets separated by commas in `META_APP_SECRET`:  
> `META_APP_SECRET="secret-agency-one,secret-agency-two,secret-builder-three"`  
> WaCRM will test inbound webhook signatures against each secret in constant time (`docs/multi-waba.md`).

---

## 9. Connecting in WaCRM Settings UI

Once the credentials, tokens, and webhooks are established, connect the real estate workspace inside WaCRM:

```
WaCRM Dashboard ──▶ Settings (/settings) ──▶ WhatsApp Connection ──▶ Fill Form ──▶ Save Configuration
```

### Step 1: Open the WhatsApp Settings Panel

1. Log in to WaCRM as an **Owner** or **Admin**.
2. Click the gear icon in the lower-left sidebar or navigate directly to `/settings`.
3. In the settings tab navigation, select **WhatsApp connection**.

### Step 2: Populate Connection Fields

| Form Field                          | Value to Enter                                                                                                                                                                                             |
| :---------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phone Number ID**                 | The numeric ID from Meta API Setup (e.g., `939656362572111`).                                                                                                                                              |
| **WhatsApp Business Account ID**    | The numeric WABA ID from Meta API Setup (e.g., `2111247669610431`).                                                                                                                                        |
| **Permanent Access Token**          | The permanent System User token generated in Section 6 (`EAAB...`).                                                                                                                                        |
| **Webhook Verify Token**            | The shared verification string chosen in Section 8.                                                                                                                                                        |
| **Two-Step Verification PIN**       | The 6-digit PIN set in WhatsApp Manager (e.g., `482910`).                                                                                                                                                  |
| **Mirror Inbound Media to Storage** | Toggle **ON** (Recommended). Automatically mirrors images, property PDFs, floor plans, and audio notes to Supabase Storage so media remains permanently accessible even if Meta temporary CDN URLs expire. |

### Step 3: Click "Save Configuration"

When you click **Save Configuration**, WaCRM executes a strict, 4-stage validation pipeline:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Agency Admin
    participant App as WaCRM Frontend
    participant API as WaCRM Backend (/api/whatsapp/config)
    participant Meta as Meta Graph API v21.0
    participant DB as Supabase DB

    Admin->>App: Clicks "Save Configuration"
    App->>API: POST {phone_number_id, waba_id, access_token, pin, verify_token}
    API->>API: Validate numeric regex on IDs & 6-digit PIN
    API->>Meta: GET /{phone_number_id} (verify_number)
    Meta-->>API: 200 OK (verified display name, status)
    API->>Meta: GET /{waba_id}/phone_numbers (waba_phone_numbers)
    Meta-->>API: 200 OK (ensures number lives under this WABA)
    API->>Meta: POST /{phone_number_id}/register with PIN (register)
    Meta-->>API: 200 OK (registers number for Cloud API webhook)
    API->>Meta: POST /{waba_id}/subscribed_apps (subscribe_waba)
    Meta-->>API: 200 OK (subscribes WABA to Meta App)
    API->>DB: Encrypt tokens with ENCRYPTION_KEY & upsert row
    API-->>App: 200 Success
    App-->>Admin: Green "Connected" Status Badge
```

### Step 4: Validate Diagnostics

After saving, verify the status indicators in the panel:

- **Connection Status:** Shows green **Connected** badge.
- **Registration Status:** Shows green badge: _"Registered with WhatsApp Cloud API"_.
- **WABA Subscription:** Shows _"Subscribed to this Meta App"_.
- Click **Test API Connection** to verify end-to-end token validity.

---

## 10. Real Estate Workflows & Go-Live Checklist

Once WhatsApp is connected, WaCRM activates its built-in real estate automation engine. Verify these core features to complete production onboarding:

### 1. Default Real Estate Pipeline (Migration 100)

Navigate to `/pipelines`. Every new account is pre-seeded with the standardized 5-stage real estate sales cycle:

1. **New (`#3b82f6` Blue):** Fresh inbound portal or ad leads awaiting first agent response.
2. **Contacted (`#8b5cf6` Violet):** Agent or chatbot has established communication.
3. **Site Visit (`#ec4899` Pink):** Prospect has agreed to an on-site property tour.
4. **Negotiation (`#f59e0b` Amber):** Unit selected; pricing, payment plans, or discounts under discussion.
5. **Booking / Token Paid (`#10b981` Emerald):** Booking amount received, agreement drafted.

### 2. Automated Real Estate Qualification Flow (Migration 156)

Navigate to `/flows`. The pre-seeded **Real Estate Qualifier (Auto)** flow is ready:

- Automatically triggers on new inbound contact creation.
- Bot engages lead on WhatsApp:
  1. Requests maximum budget in ₹ INR.
  2. Presents configuration buttons (`1 BHK`, `2 BHK`, `3+ BHK`, `Villa`).
  3. Captures preferred localities.
  4. Updates lead record and round-robin assigns the conversation to an available sales agent.
- _Activation:_ Open `/flows`, review the nodes, and toggle status from **Draft** to **Active**.

### 3. Automated Site Visit Logistics (Migration 115)

Navigate to `/automations`. The following site visit triggers are active:

- **T-24h Visit Confirmation:** Sends WhatsApp confirmation to the prospect 24 hours before the scheduled site visit.
- **T-2h Visit Reminder:** Sends last-minute location pin, sales executive contact, and pickup instructions 2 hours before the visit.
- **No-Show Recovery:** Automatically triggers a polite re-engagement message if an agent marks a visit as `no_show`.

### 4. Meta 24-Hour Service Window Compliance

WhatsApp enforces strict customer protection rules:

- **Inside 24-Hour Window:** When a customer sends a message to your WhatsApp number, a **24-hour customer service window** opens. Agents can send free-form text, floor plans, pricing sheets, images, and voice notes directly from `/inbox`.
- **Outside 24-Hour Window:** Once 24 hours have elapsed without a customer reply, Meta blocks free-form text messages. You can **only** re-engage the customer using an **approved Meta Message Template** (e.g., Follow-up, Price Drop alert, Site Visit invite).

### 5. Creating Real Estate Message Templates

Navigate to `/broadcasts` or open the template picker in `/inbox`:

1. **Brochure Delivery Template:**
   - _Category:_ `MARKETING` or `UTILITY`
   - _Header:_ Document (PDF)
   - _Body:_ `Hello {{1}}, thank you for your interest in {{2}}. Attached is the project brochure, floor plans, and pricing breakdown. Would you like to schedule a site visit this weekend?`
   - _Buttons:_ Quick Reply (`Schedule Visit`, `Speak to Agent`)
2. Submit the template. Meta automated reviewers approve standard utility/marketing templates within 15 minutes to 2 hours.

### 6. Connecting Inbound Real Estate Portals

Navigate to `/integrations` to connect your primary lead sources:

- **99acres / MagicBricks / Housing.com / NoBroker:** Copy the unique webhook URL and secret token provided on each tile and paste it into your portal developer account or forward portal lead notification emails to your CRM parsing address.
- **Meta Lead Ads:** Connect your Facebook Page to automatically pull lead forms into WaCRM with immediate WhatsApp auto-reply.

### 7. Team Setup & Presence Tracking

Navigate to `/team`:

1. Click **Invite Member** to send email invites to sales agents and managers.
2. Assign roles:
   - `owner`: Full control over billing, team, properties, and WhatsApp configuration.
   - `admin`: Manages properties, deals, templates, and agent reassignments.
   - `agent`: Access to `/inbox` (Mine & Unassigned tabs), assigned deals, and site visits.
3. Train agents to use the top-bar presence indicator (`Online`, `Away`, `Offline`). The auto-assignment engine routes leads only to active, available agents.

---

## 11. Troubleshooting & Meta Error Code Reference

When a Meta API call fails, WaCRM displays the exact failing step, field, Meta error code, subcode, and `fbtrace_id`. Use this reference table for immediate resolution:

| Error Code / Subcode     | Failing Step                            | Root Cause                                              | Exact Resolution                                                                                                                                         |
| :----------------------- | :-------------------------------------- | :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **190 / 463**            | `verify_number`                         | **Access token expired.** Temporary 24h token was used. | Generate a **Permanent System User Token** with `Never` expiration in Meta Business Settings (Section 6).                                                |
| **190 / 460, 467**       | `verify_number`                         | **Token invalidated or password changed.**              | System user token was deleted or revoked. Generate a fresh System User token and re-save in WaCRM.                                                       |
| **10 / 200–299**         | `subscribe_waba`                        | **Insufficient permissions or asset not assigned.**     | The System User lacks `whatsapp_business_management` or was never assigned to the WABA in Business Settings → System Users → Add Assets.                 |
| **100 / 33**             | `verify_number` or `waba_phone_numbers` | **Unsupported GET request / Invalid ID.**               | Phone Number ID or WABA ID is mistyped, contains non-numeric characters, or belongs to a different Business Portfolio than the access token.             |
| **Mismatch Warning**     | `waba_phone_numbers`                    | **Phone number lives under a different WABA.**          | The Phone Number ID entered does not belong to the WABA ID entered. Check Meta API Setup to verify both IDs belong to the same account.                  |
| **133010**               | `register`                              | **Number not registered with Cloud API.**               | Phone number has not been registered. Enter the 6-digit Two-Step Verification PIN in WaCRM settings and click Save.                                      |
| **133005 / 136025**      | `register`                              | **Wrong Two-Step Verification PIN.**                    | The 6-digit PIN does not match. Open WhatsApp Manager → Phone numbers → Two-step verification, reset the PIN, and re-enter in WaCRM.                     |
| **133008 / 133009**      | `register`                              | **PIN attempts temporarily locked.**                    | Too many incorrect PIN attempts. Wait 1 to 24 hours before attempting registration again with the verified PIN.                                          |
| **131031 / 368**         | Any                                     | **Account restricted or locked by Meta.**               | Meta has flagged or suspended the WABA due to policy violations or incomplete business verification. Check **Account Quality** in Meta Business Manager. |
| **4 / 17 / 613 / 80007** | Any                                     | **API rate limit exceeded.**                            | Meta is temporarily rate-limiting requests. Wait 5 minutes and retry.                                                                                    |
| **HTTP 401 (Webhook)**   | Inbound Webhook                         | **HMAC signature verification failed.**                 | The incoming delivery was signed with a secret missing from server `META_APP_SECRET`. Check that `META_APP_SECRET` matches your Meta App Secret.         |
| **HTTP 409 (Conflict)**  | `handleSave`                            | **Phone Number ID already claimed.**                    | That WhatsApp number is already connected to another account on this WaCRM instance. Each number can only bind to one tenant.                            |
| **Decryption Error**     | `GET /config`                           | **ENCRYPTION_KEY changed or corrupted.**                | The server's `ENCRYPTION_KEY` changed after the token was saved. Click **Reset Configuration** in WaCRM and re-save your credentials.                    |

---

## 12. Production Maintenance & Messaging Quality

### WhatsApp Messaging Tiers

Meta assigns each phone number a daily messaging tier for business-initiated conversations (templates):

- **Unverified Business:** 250 business-initiated conversations / 24 hours.
- **Tier 1 (Standard Verified):** 1,000 conversations / 24 hours.
- **Tier 2:** 10,000 conversations / 24 hours.
- **Tier 3:** 100,000 conversations / 24 hours.
- **Tier 4:** Unlimited conversations / 24 hours.

_Tier Upgrades occur automatically_ when your real estate broadcast volume reaches 50% of your current tier limit within a 7-day period, provided your phone number maintains a **High** quality rating.

### Maintaining High Quality Rating

Real estate leads can report or block numbers if spam occurs. To prevent number blocking:

1. **Never blast unsegmented cold lists:** Use WaCRM `/broadcasts` tag filtering to target prospects matching the exact budget and BHK configuration.
2. **Include Opt-Outs:** Always add a quick-reply button on marketing broadcasts (e.g., `Unsubscribe` or `Stop Updates`).
3. **Strict SLA Compliance:** Ensure agents respond within 15 minutes of an inbound inquiry to maintain customer engagement.
4. **Monitor Quality Rating in WhatsApp Manager:** If your rating drops to **Medium** or **Low**, pause broadcasts immediately and review your messaging content.
