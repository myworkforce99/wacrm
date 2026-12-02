# Meta App Review & Legal Compliance Suite (Multi-Vertical Ready)

This directory contains the complete, legally grounded, and technical architecture-aligned documents required by **Meta Platforms, Inc.** for **App Review, Business Verification, and WhatsApp Tech Provider Onboarding**.

The suite is **future-proofed**: It defines **SmartShift CRM** as a **Multi-Tenant Vertical Business Messaging & CRM Platform**, featuring **Real Estate** as the flagship vertical alongside modular architecture for **Education & Coaching**, **Solar & Clean Energy**, **Architecture & Interior Design**, and **Professional Services**.

---

## 📁 Files Included

| File                                                                   | Document                            | Purpose & Meta Location                                                                        |
| :--------------------------------------------------------------------- | :---------------------------------- | :--------------------------------------------------------------------------------------------- |
| **[`PRIVACY_POLICY.md`](./PRIVACY_POLICY.md)**                         | **Privacy Policy**                  | **App Dashboard > App settings > Basic > Privacy Policy URL**                                  |
| **[`TERMS_OF_SERVICE.md`](./TERMS_OF_SERVICE.md)**                     | **Terms of Service**                | **App Dashboard > App settings > Basic > Terms of Service URL**                                |
| **[`DATA_DELETION_INSTRUCTIONS.md`](./DATA_DELETION_INSTRUCTIONS.md)** | **User Data Deletion Instructions** | **App Dashboard > App settings > Basic > User data deletion > Data Deletion Instructions URL** |

---

## 🛠️ Step 1: Customize the Placeholders

Before hosting these pages, replace the following bracketed placeholders with your actual business information:

1. `[Company / Legal Entity Name]` — Your registered company or LLC name (must match your Meta Business Verification documents exactly).
2. `[yourdomain.com]` — The public domain where your website or landing pages are hosted (e.g. `smartshiftcrm.com`, `yourcompany.com`).
3. `[privacy@yourdomain.com]` & `[support@yourdomain.com]` — Active email addresses monitored by your team.
4. `[Full Physical Address, City, State, Postal Code, Country]` — Physical business address matching your official incorporation / GST / tax documents.
5. `[+91 XX XXXXXXXX]` — Official support or compliance contact phone number.
6. `[Jurisdiction / City, State]` — Governing law jurisdiction (e.g., _Bengaluru, Karnataka, India_ or _Delaware, United States_).

---

## 🌐 Step 2: Hosting the Pages

Since these pages are hosted in your external website repository, you can publish them at clean canonical URLs, for example:

- Privacy Policy: `https://yourdomain.com/privacy`
- Terms of Service: `https://yourdomain.com/terms`
- Data Deletion Instructions: `https://yourdomain.com/data-deletion`

_(Ensure HTTPS is enabled and the pages are publicly accessible without authentication, as Meta automated crawlers and human reviewers will inspect them)._

---

## 🎯 Step 3: Meta App Dashboard Configuration

Go to [Meta for Developers](https://developers.facebook.com/apps) > Your App:

1. **App settings > Basic:**
   - **Privacy Policy URL:** Enter `https://yourdomain.com/privacy`
   - **Terms of Service URL:** Enter `https://yourdomain.com/terms`
   - **User data deletion:** Select **Data Deletion Instructions URL** and enter `https://yourdomain.com/data-deletion`
   - **App icon & Category:** Upload a high-resolution 1024x1024 app icon; set Category to **Business and Pages** or **Messenger**.

2. **Facebook Login for Business > Client OAuth settings:**
   - **Valid OAuth redirect URIs:** Add `https://crm.yourdomain.com/api/social/callback`
   - **Allowed domains for the JavaScript SDK:** Add `https://crm.yourdomain.com`

---

## 🛡️ Multi-Vertical Architecture & Future Expansion

These documents are structured with a **core + modular vertical design**:

- **Universal Meta Ground Truth:** All verticals share the exact same WhatsApp Cloud API rules (24-hour service window, opt-in consent, template message approval, AES-256-GCM token encryption, multi-tenant RLS isolation, and data deletion workflows).
- **Modular Vertical Plugins:** Real Estate (RERA compliance), Coaching (student data privacy), Solar (quotation transparency), and Architecture (design IP) sit within dedicated clauses.
- **Zero Re-Review Risk:** As you launch new vertical plugins or onboarding flows, you will **not** trigger Meta verification failures or re-reviews, because the overarching data handling and Meta compliance invariants remain valid and consistent.
