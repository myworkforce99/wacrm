# User Data Deletion Instructions & Policy

**Effective Date:** November 4, 2026  
**Last Updated:** November 4, 2026

---

## 1. Overview & Purpose

According to **Meta Platform Terms**, **WhatsApp Business Policies**, and international privacy frameworks (including the **GDPR**, **CCPA**, and the **Indian DPDP Act, 2023**), any user who interacts with **SmartShift CRM** ("we," "our," or "the Platform") through Facebook Login, WhatsApp Business Cloud API, Instagram Graph API, or Meta Lead Ads has the right to request the deletion of their personal data and revoke application permissions.

SmartShift CRM operates as a multi-tenant business messaging and vertical CRM platform serving organizations across various industries (including Real Estate, Education & Coaching, Solar & Clean Energy, Architecture & Interior Design, and Professional Services). This policy applies universally across all customer accounts and industry verticals.

This page provides transparent, step-by-step instructions on how:

1. **Meta / Facebook Users** can remove the app and revoke permissions from their Meta account.
2. **Business Customers (Administrators & Agents)** can disconnect Meta integrations and purge organization data directly from SmartShift CRM.
3. **End-User Consumers & Leads (Prospective Clients, Buyers, Students, Inquirers)** can request the complete erasure of their personal information and conversation history.
4. **Developers & Reviewers** can verify our automated Data Deletion Callback architecture and compliance tracking mechanism.

---

## 2. Method 1: Removing SmartShift CRM Access Directly from Meta / Facebook

If you connected your WhatsApp Business Account (WABA), Facebook Page, or Instagram account via **Facebook Login for Business**, you can remove the SmartShift CRM application and revoke all granted permissions directly from your Meta settings at any time:

### Step-by-Step Instructions:

1. Log in to your Facebook account on a desktop or mobile browser.
2. Click your profile picture in the top-right corner and select **Settings & privacy**, then click **Settings**.
3. In the left navigation sidebar, navigate to:
   - For Personal / Page accounts: **Apps and Websites**
   - For Business Portfolio / WABA managers: **Business Integrations** (or visit `https://www.facebook.com/settings?tab=business_tools`)
4. In the list of active applications, locate **[SmartShift CRM / Your Meta App Name]**.
5. Click **View and edit** or check the box next to the app name, then click the **Remove** button.
6. _(Optional)_ A modal will appear asking if you wish to allow Facebook to notify the developer and delete content posted by the application. Check the confirmation box if you want Facebook to request the deletion of published posts.
7. Click **Remove** to confirm.

> **What happens automatically:** Meta immediately invalidates all active access tokens granted to our application. Our system detects the token revocation on the next API cycle or webhook verification and marks the corresponding integration as inactive.

---

## 3. Method 2: In-App Disconnection & Deletion (For Account Administrators)

Account Administrators and Owners can disconnect connected Meta assets directly within the SmartShift CRM dashboard:

### A. Disconnecting WhatsApp Business Cloud API

1. Log in to your SmartShift CRM dashboard with an `admin` or `owner` account.
2. Navigate to **Settings** (`/settings`) from the sidebar and select the **WhatsApp** tab.
3. Scroll to the **Meta Connection Status** card.
4. Click **Reset Configuration** or **Disconnect WhatsApp**.
5. Confirm the action in the prompt.
6. **Result:**
   - The encrypted access token (`access_token_enc`) and encrypted 2FA PIN (`pin_enc`) are immediately and permanently erased from the `whatsapp_config` table.
   - The webhook subscription is detached, stopping all inbound and outbound message synchronization.

### B. Disconnecting Facebook Pages & Instagram Accounts

1. In the dashboard sidebar, navigate to **Social Media** (`/social-media`).
2. Click on **Connected Accounts** (or **Manage Accounts**).
3. Next to the connected Instagram or Facebook profile, click the **Disconnect** icon or button.
4. Confirm deletion.
5. **Result:**
   - The stored platform token (`access_token_enc`) is revoked and erased.
   - Any pending or scheduled posts associated with that account are marked as canceled.

### C. Complete Organization & CRM Workspace Deletion

If an Account Owner wishes to permanently close their entire workspace and wipe all associated data:

1. The Account Owner may submit an account closure request via **Settings > Account > Delete Account** or email **privacy@[yourdomain.com]**.
2. Upon confirmation, our engineering team executes a complete tenant purge, wiping all records from our PostgreSQL database (`accounts`, `contacts`, `deals`, `properties`, `site_visits`, `messages`, `conversations`) and purging all uploaded assets from our cloud storage buckets.

---

## 4. Method 3: End-User & Lead Data Deletion (Prospective Clients, Buyers, Students & Inquirers)

If you are an individual consumer, prospective client, buyer, or student who received WhatsApp messages from an organization using SmartShift CRM, or if you submitted your contact details through a Meta Lead Ad or business inquiry form, you have the right to request the complete deletion of your contact profile and chat history.

You can initiate deletion through either of the following channels:

### Option A: Direct In-Chat WhatsApp Opt-Out (Fastest)

1. Open the WhatsApp conversation with the business.
2. Send a reply containing any of the following standard keywords:
   - **`STOP`**
   - **`UNSUBSCRIBE`**
   - **`DELETE MY DATA`**
3. **Result:** The system immediately halts automated flows, cancels upcoming appointment/visit reminders, tags the conversation as opted out, and notifies the assigned agent to archive or purge the lead record.

### Option B: Formal Data Deletion Request via Email

To request a permanent, across-the-board deletion of your personal records from our databases:

- Send an email to: **privacy@[yourdomain.com]**
- **Email Subject:** `Data Deletion Request - WhatsApp Lead`
- **Information to Include in the Body:**
  - Your Full Name
  - Your WhatsApp Phone Number (in full international format, e.g., `+91 98765 43210`)
  - The Name of the Organization / Business / Institute you interacted with (if known)
  - A clear statement requesting the deletion of your personal information.

---

## 5. What Data is Deleted vs. Retained

When a valid data deletion request is processed, our system executes the following operations:

| Category                 | Specific Data Elements                                                                                                                    | Action Taken                                                                                                        |
| :----------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| **Meta Credentials**     | WhatsApp Business tokens, 2FA PINs, Facebook/Instagram OAuth tokens.                                                                      | **Permanently purged immediately** from encrypted storage.                                                          |
| **Messaging & Chats**    | Inbound & outbound messages, audio notes, location coordinates, interactive button selections.                                            | **Permanently deleted** from the `messages` and `conversations` tables.                                             |
| **Media Files**          | Uploaded catalogs, photos, PDF brochures, cost sheets, course guides, design files.                                                       | **Permanently wiped** from Supabase Storage buckets.                                                                |
| **Lead Profiles**        | Phone number, name, email, qualification details (budget, property preference, course interest, solar capacity, design scope), and notes. | **Permanently erased** from `contacts` and `lead_details` tables.                                                   |
| **Appointments & Deals** | Scheduled appointments, site visit logs, consultation bookings, deal pipeline stages.                                                     | **Permanently deleted** or unlinked and purged.                                                                     |
| **Statutory Audit Logs** | Financial billing invoices (for SaaS subscription) and compliance audit timestamps.                                                       | **Retained in anonymized format** strictly for legal, tax, or anti-fraud compliance for the period mandated by law. |

---

## 6. Processing Timelines & Tracking Confirmation Code

In accordance with Meta Platform Guidelines and data privacy laws:

- **Initial Acknowledgment:** Within **48 business hours** of receiving your email request.
- **Completion SLA:** All identifiable personal data, API tokens, and chat histories are permanently purged within **30 calendar days** (and typically within **72 hours** for token and lead record erasures).
- **Confirmation Tracking Code:**  
  Upon initiation of a manual or automated deletion request, our privacy team generates and issues a unique **Confirmation Code** (e.g., `DEL-2026-XXXXXXXX`) sent to your registered email or phone number. You can quote this confirmation code to check the status of your request at any time.

---

## 7. Technical Implementation: Automated Meta Deletion Callback

_(For Meta Reviewers and Technical Auditors)_

SmartShift CRM supports Meta’s automated **Data Deletion Request Callback** specification:

1. When a user removes the SmartShift CRM application and requests data deletion via Facebook, Meta's servers send an HTTP POST request containing a `signed_request` parameter to our configured callback endpoint:  
   `POST https://[yourdomain.com]/api/auth/meta-data-deletion`
2. **Signature Verification:** The endpoint verifies the signature using the configured `META_APP_SECRET` and `HMAC-SHA256` hashing to ensure authenticity.
3. **Tenant & User Resolution:** The decoded payload yields the user's platform ID (`user_id`). The system identifies all associated records in `whatsapp_config` and `social_accounts` and initiates asynchronous purging.
4. **Response Payload:** The endpoint immediately responds with the JSON structure mandated by Meta:
   ```json
   {
     "url": "https://[yourdomain.com]/data-deletion/status?id=DEL-2026-A8F93B",
     "confirmation_code": "DEL-2026-A8F93B"
   }
   ```
5. **Status Verification Page:** The returned URL allows the user to independently verify that their deletion request has been scheduled, processed, and finalized.

---

## 8. Contact Our Data Protection Officer

For any questions, verification of deletion requests, or privacy concerns, please contact our designated privacy department:

- **Attn:** Data Protection & Privacy Compliance Officer
- **Company Name:** [Your Registered Company / Entity Name]
- **Privacy Email:** [privacy@yourdomain.com]
- **Support Email:** [support@yourdomain.com]
- **Registered Address:** [Full Physical Address, City, State, Postal Code, Country]
- **Phone / WhatsApp Helpline:** [+91 XX XXXXXXXX]

_We take data privacy and regulatory compliance with the utmost seriousness and guarantee zero retention of personal data once a validated deletion request has concluded._
