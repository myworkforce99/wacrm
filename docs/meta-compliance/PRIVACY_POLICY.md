# Privacy Policy

**Effective Date:** December 25, 2026  
**Last Updated:** December 25, 2026

---

## 1. Introduction & Overview

Welcome to **SmartShift CRM** ("we," "our," "us," or "the Platform"), a multi-tenant, WhatsApp-first B2B Vertical Customer Relationship Management (CRM) and business messaging suite operated by **[Company / Legal Entity Name]** ("Company", "Controller").

SmartShift CRM provides an enterprise software platform designed to manage customer communication, multi-agent shared inboxes, lead qualification, property inventory sharing, site-visit scheduling, and automated marketing for **Real Estate & Property Development** teams (including builders, developers, brokerages, and channel partners).

This Privacy Policy describes how we collect, use, store, process, and protect your information when you access or use:

1. The SmartShift CRM web application and mobile dashboards (the "Platform" or "Service");
2. Our integrations with **Meta Platforms, Inc.** ("Meta"), including the **WhatsApp Business Cloud API**, **Meta Embedded Signup (v4)**, **Facebook Pages**, **Instagram Professional Accounts**, and **Meta Lead Ads**;
3. Our specialized vertical modules, custom fields, and workflow automations;
4. Our public developer REST APIs (`/api/v1`) and Model Context Protocol (MCP) services; and
5. Any related websites, portals, or tools operated by us.

We are committed to safeguarding personal and commercial data in full compliance with applicable privacy frameworks, including the **Indian Digital Personal Data Protection Act, 2023 (DPDP Act)**, the **General Data Protection Regulation (GDPR)** (EU/UK), and the **California Consumer Privacy Act (CCPA)**, alongside **Meta's Platform Terms and Developer Policies**.

If you have questions about this Privacy Policy, please contact our Data Protection & Grievance Officer at:  
📧 **privacy@[yourdomain.com]** | 📍 **[Company Physical Registered Address]**

---

## 2. Roles: Data Controller vs. Data Processor

To clarify our privacy responsibilities, please note the two distinct capacities in which we operate:

1. **SmartShift CRM as a Data Controller:**  
   We act as a Data Controller for our registered business customers' account data—including organizational profiles, administrator and team member credentials, billing/subscription records, service telemetry, and direct support communications.

2. **SmartShift CRM as a Data Processor / Intermediary:**  
   When our business customers (e.g., real estate brokerages, property developers, and channel partners) use SmartShift CRM to manage customer leads, communicate with prospective buyers/tenants via WhatsApp, ingest portal leads, and progress sales pipelines, **the customer organization acts as the Data Controller** and **SmartShift CRM acts as the Data Processor**. We process such customer and messaging data strictly under the customer organization's instruction and our [Terms of Service](#).

---

## 3. Information We Collect

We collect information directly from you, automatically through your use of the platform, and via authorized third-party integrations (specifically Meta).

### A. Information Provided by Registered Business Users

- **Account & Profile Data:** Full name, business email address, phone number, company/organization name, team role (`owner`, `admin`, `agent`, `viewer`), profile avatar, and login credentials.
- **Property Inventory & Catalog Data:**
  - _Real Estate:_ Property listings, unit configurations (`1BHK`-`4BHK`, Villa, Plot, Commercial), carpet areas, pricing in Indian Rupees (₹ INR) or local currencies, unit facing directions, possession timelines, floor plans, brochures, cost sheets, and **RERA registration IDs**.
- **Lead Ingestion & Qualification Data:** Contact details of prospective buyers and tenants (names, phone numbers, email addresses), budget ranges, location preferences, BHK/configuration preferences, purchase intent, scheduled site visits, and consultation notes.
- **Support Inquiries:** Information submitted when requesting technical assistance or filing product feedback.

### B. Meta Platform Data (Collected via Meta APIs & OAuth)

When an authorized account administrator connects a WhatsApp Business Account (WABA), Facebook Page, or Instagram Professional Account via **Meta Embedded Signup (v4)** or **Facebook Login for Business**, we access data strictly under the permissions granted:

- **WhatsApp Business Cloud API (`whatsapp_business_messaging`, `whatsapp_business_management`):**
  - **Business Identifiers:** WhatsApp Business Account ID (WABA ID), Phone Number ID, Business Portfolio ID, and verified display name.
  - **Encrypted API Credentials:** System user access tokens and 6-digit registration PINs. **All Meta access tokens and PINs are encrypted at rest using industry-grade AES-256-GCM encryption.**
  - **Messaging Telemetry & Content:** Inbound and outbound WhatsApp messages, timestamps, delivery statuses (`sent`, `delivered`, `read`, `failed`), interactive responses (button clicks, list selections), and template configurations.
  - **Media Attachments:** Inbound and outbound media files (images, audio notes, PDF cost sheets, property brochures, course guides, design files) delivered via Meta Webhooks or sent by agents.

- **Instagram & Facebook Pages (`instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`):**
  - **Social Profile Data:** Connected Facebook Page ID, Page name, Instagram Professional User ID, username, and profile picture.
  - **Marketing Content & Posts:** Captions, attached inventory specifications, hashtags, scheduled publication timestamps, post status (`draft`, `scheduled`, `publishing`, `published`, `failed`), and post engagement telemetry.
  - **Encrypted OAuth Tokens:** Stored exclusively in encrypted format (`access_token_enc`) and refreshed according to Meta OAuth standards.

- **Meta Lead Ads & External Ingestion Webhooks:**
  - When prospects submit lead generation forms via Meta Lead Ads or third-party vertical portals (e.g., 99acres, MagicBricks, Shiksha, Justdial), we ingest the lead's submitted phone number, name, campaign ID, and custom questionnaire answers.

### C. Automatically Collected Technical Data

- **Log & Device Data:** IP address, browser type and version, operating system, time zone, referring URLs, request timestamps, and system performance metrics.
- **Audit Trail & Activity Data:** Immutable activity records documenting lead assignment (`assignment_history`), deal stage transitions, agent availability toggles (`profiles.is_available`), and team first-response SLA durations.
- **Session Cookies:** Strictly necessary HTTP session cookies used to authenticate web requests and maintain secure sessions (`withRefreshedCookies`). We do not use third-party tracking cookies for behavioral advertising.

---

## 4. How We Use Your Information (Purposes of Processing)

We process information strictly for legitimate commercial, operational, and regulatory purposes across our base platform and specialized vertical plugins:

| Purpose                                         | Legal Basis (GDPR / DPDP)       | Data Utilized                                                                                                                                          |
| :---------------------------------------------- | :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Operating the Shared WhatsApp Inbox**         | Performance of Contract         | Lead phone numbers, message content, timestamps, delivery telemetry.                                                                                   |
| **Enforcing the 24-Hour Meta Service Window**   | Compliance with Platform Rules  | Timestamps of customer inbound messages to enforce free-form vs. approved template messaging.                                                          |
| **Lead Routing & Anti-Poaching Controls**       | Legitimate Interests / Contract | Round-robin distribution, agent workloads, team availability, atomic lead claims.                                                                      |
| **Real Estate Compliance & Catalog Management** | Compliance with Laws & Contract | Real estate RERA verification, accurate property pricing, and listing integrity.                                                                       |
| **Multi-Channel Social Media Marketing**        | Consent / Contract              | Captions, attached inventory specs, media assets, Meta Graph API tokens.                                                                               |
| **Appointment & Site Visit Logistics**          | Performance of Contract         | Scheduled dates, consultation locations, automated WhatsApp reminders at T-24h and T-2h.                                                               |
| **AI Draft Assistance & Co-Pilot**              | Legitimate Interests / Consent  | Agent message drafts, knowledge base embeddings (`pgvector`), caption tone styling. _(Customer data is never used to train public foundation models)._ |
| **System Security & Tenant Isolation**          | Legal Obligation / Security     | Rate limiting, session verification, PostgreSQL Row Level Security (RLS) enforcement.                                                                  |

---

## 5. How We Share & Disclose Information

We do not sell, rent, or commercialize your personal data or customer lead information. We disclose data solely to authorized sub-processors necessary to operate the Platform:

1. **Meta Platforms, Inc.:** To dispatch outbound WhatsApp messages, receive inbound webhooks, register WABA phone numbers, fetch message templates, and publish approved social media posts via Meta Graph API (v21.0+).
2. **Cloud & Database Infrastructure (Supabase Inc.):** Multi-tenant isolated PostgreSQL storage, authentication, and encrypted media storage. Every database table enforces **PostgreSQL Row Level Security (RLS)** ensuring total tenant boundary enforcement.
3. **Application Hosting Providers:** Secure enterprise cloud infrastructure (e.g., Vercel, dedicated VPS) employing TLS 1.3 encryption.
4. **Customer-Configured Vertical Portals:** Inbound webhook data exchanges with platforms explicitly configured by the customer organization.
5. **Legal & Regulatory Authorities:** When mandated by applicable law, court order, or governmental regulation.

---

## 6. Data Security, Isolation & Encryption Standards

We employ enterprise-grade technical and organizational safeguards:

- **Cryptographic Token Encryption:** All Meta access tokens, 6-digit registration PINs, and social media OAuth tokens are encrypted at rest using **AES-256-GCM** via dedicated server-side encryption keys (`ENCRYPTION_KEY`). Tokens are never returned in client API responses.
- **Strict Multi-Tenant Row Level Security (RLS):** Every database table housing customer or lead data enforces multi-tenant boundary checks using `is_account_member(account_id)`. Users belonging to one business account cannot access or query data belonging to another account.
- **Role-Based Access Control (RBAC):** Permissions are strictly segmented across roles: `owner`, `admin`, `agent`, and `viewer`. Agent access is bounded to assigned leads, with administrative override reserved for authorized managers.
- **Encryption in Transit:** All network communication (HTTPS, WebSockets, Realtime channels) is encrypted using TLS 1.3.
- **Meta Webhook Signature Verification:** Every incoming webhook payload from Meta is cryptographically validated via `HMAC-SHA256` using the configured `META_APP_SECRET`.

---

## 7. Data Retention & Archival

- **Account & Profile Data:** Retained for the duration of the active customer subscription. Upon account closure, data is removed in accordance with our [User Data Deletion Policy](#).
- **WhatsApp Messages & Lead Records:** Retained in the customer's tenant workspace until deleted or purged by an authorized Account Administrator.
- **Inbound Media Files:** Cached media files delivered via WhatsApp webhooks or uploaded by users are stored securely in Supabase Storage and may be removed or archived periodically based on account storage policies.
- **Audit & Security Logs:** Stored for up to 180 days for security auditing, fraud prevention, and regulatory compliance.

---

## 8. Real Estate Regulatory & Industry Considerations

### Real Estate & Property Development

- Real estate inventory is tracked alongside verified **RERA registration IDs** (`rera_id`) under the Real Estate (Regulation and Development) Act, 2016.
- Property pricing is formatted in Indian Rupees (`formatINR()`) and configured workspace currencies.
- Floor plans, brochures, and cost sheets uploaded by a workspace remain the confidential commercial property of that organization.

---

## 9. Your Rights & Choices (Data Subject Rights)

Under applicable data protection laws (including the DPDP Act 2023, GDPR, and CCPA), you have the following rights:

- **Right of Access:** Request a copy of the personal data we hold about you.
- **Right to Rectification:** Request correction of inaccurate or incomplete information.
- **Right to Erasure ("Right to be Forgotten"):** Request the permanent deletion of your personal data from our systems (see Section 10).
- **Right to Restrict or Object to Processing:** Object to specific processing activities, such as automated lead qualification or promotional broadcasts.
- **Right to Data Portability:** Request an export of your contacts, deals, and catalog data in standard machine-readable formats (e.g., CSV, JSON).
- **Right to Withdraw Consent:** Where processing is based on consent, you may withdraw your consent at any time.

To exercise any of these rights, contact our privacy team at **privacy@[yourdomain.com]**.

---

## 10. User Data Deletion Instructions (Meta Compliance)

In compliance with **Meta Platform Policies**, we provide comprehensive self-service and assisted mechanisms for users and leads to request the deletion of data obtained through Meta integrations:

1. **Disconnecting Meta Integrations (Self-Service):**
   - Account Administrators can disconnect WhatsApp at any time via **Settings > WhatsApp > Disconnect / Reset Configuration**.
   - Social accounts can be unlinked via **Social Media > Connected Accounts > Disconnect**.
   - Disconnecting immediately deletes the stored encrypted Meta access tokens and unregisters webhook subscriptions.
2. **Revoking Permissions via Facebook / Meta:**  
   Users can remove our application's access directly via **Facebook Settings > Settings & Privacy > Business Integrations** (or **Apps and Websites**) and selecting **Remove**.
3. **End-User / Lead Deletion Requests:**  
   Prospective clients who interacted with a business via WhatsApp can opt out by replying `"STOP"` or submit a formal deletion request.
4. **Dedicated Data Deletion Guide:**  
   For complete step-by-step instructions and tracking details, please visit our public **[User Data Deletion Instructions Page](DATA_DELETION_INSTRUCTIONS.md)**.

---

## 11. WhatsApp Messaging & Anti-Spam Compliance

Our platform is engineered from the ground up to uphold the **WhatsApp Business Messaging Policy**:

- **24-Hour Customer Service Window:** Free-form text and media messages can only be dispatched within 24 hours of a customer-initiated message.
- **Template Message Enforcement:** Outside the 24-hour service window, the composer is strictly locked, and only Meta-approved message templates (`message_templates`) may be transmitted.
- **Opt-In Requirement:** Customers represent and warrant that they have obtained verifiable opt-in consent from individuals before sending proactive template broadcasts.
- **Opt-Out Compliance:** Customers must immediately honor customer requests to discontinue communication.

---

## 12. Children's Privacy

The Platform is a business-to-business (B2B) software suite designed strictly for commercial organizations and adult professionals. It is not directed to individuals under 18 years of age, and we do not knowingly collect personal data from children.

---

## 13. Changes to this Privacy Policy

We may update this Privacy Policy periodically to reflect enhancements, new vertical modules, or updated regulatory guidelines. When updates are published, the "Last Updated" date will be revised. Material changes will be communicated via in-app dashboard notices or direct email notifications to Account Owners.

---

## 14. Contact & Grievance Redressal

If you have questions, feedback, or grievances regarding this Privacy Policy or our data processing practices, please reach out to our designated officer:

- **Attn:** Data Protection & Grievance Officer
- **Company Name:** [Your Registered Company / Entity Name]
- **Email:** [privacy@yourdomain.com]
- **Support Email:** [support@yourdomain.com]
- **Registered Address:** [Full Physical Address, City, State, Postal Code, Country]
- **Contact Phone:** [+91 XX XXXXXXXX]

_We commit to acknowledging all formal privacy inquiries within 48 business hours and resolving substantiated requests within 30 days._
