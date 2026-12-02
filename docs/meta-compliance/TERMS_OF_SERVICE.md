# Terms of Service

**Effective Date:** November 4, 2026  
**Last Updated:** November 4, 2026

---

## 1. Acceptance of Terms

These Terms of Service ("Terms," "Agreement") constitute a legally binding contract between **[Company / Legal Entity Name]** ("Company," "we," "us," or "our") and the legal entity or individual ("Customer," "you," or "your") accessing or using the **SmartShift CRM** software platform, website, applications, APIs, and associated services (collectively, the "Service" or "Platform").

By creating an account, connecting via Meta Embedded Signup, accessing our dashboards, or utilizing our public APIs, you agree that you have read, understood, and agree to be bound by these Terms and our [Privacy Policy](PRIVACY_POLICY.md). If you are entering into this Agreement on behalf of a company, brokerage, institution, or agency, you represent and warrant that you have full legal authority to bind that entity to this Agreement.

**IF YOU DO NOT AGREE TO THESE TERMS, YOU MUST NOT REGISTER FOR, ACCESS, OR USE THE SERVICE.**

---

## 2. Description of the Service & Vertical Modules

**SmartShift CRM** is an extensible, multi-tenant, WhatsApp-first B2B Vertical Customer Relationship Management (CRM) and business messaging suite. The Service provides a robust foundation for multi-agent communication, lead qualification, and pipeline tracking across diverse industry verticals through specialized modules and plugins:

### 2.1 Core Base Features (Universal Across All Verticals)

- **Multi-Agent WhatsApp Shared Inbox:** Real-time conversation management, team routing, lead assignment, and customer communication via the Meta WhatsApp Business Cloud API.
- **Lead Qualification & Portal Integration:** Ingestion of leads from online portals, website webhooks, and Meta Lead Ads; automated phone normalization (`+91` E.164); custom qualification fields; and first-response SLA monitoring.
- **Deals & Pipeline Tracking:** Customizable sales stages, Kanban boards, stage-weighted forecasting, and deal lifecycle auditing.
- **Multi-Channel Social Media Marketing:** Marketing post composition, AI-assisted caption drafting, post approval workflows, and automated scheduling to connected Facebook Pages and Instagram Professional accounts via Meta Graph API.
- **Visual Automations & Qualifier Flows:** Drag-and-drop conversational bots for 24/7 lead qualification before human agent handoff.
- **Developer Interfaces:** Scoped Public REST API (`/api/v1`) and Model Context Protocol (MCP) server.

### 2.2 Specialized Vertical Plugins & Modules

The Platform supports vertical-specific modules tailored to specialized commercial workflows:

1. **Real Estate & Property Development:** Inventory listings, verified RERA registration indicators, floor plan sharing, Indian Rupee (`formatINR()`) pricing, and site visit scheduling with pickup logistics.
2. **Education, Coaching & EdTech:** Course catalogs, batch scheduling, prospective student counseling, admission pipeline tracking, and academic reminder broadcasts.
3. **Renewable Energy & Solar Installations:** Solar capacity requirements (kW/MW), rooftop assessment scheduling, proposal tracking, and system quotation delivery.
4. **Architecture, Interior Design & Contracting:** Design portfolio dispatch, project consultation bookings, blueprint/media distribution, and milestone tracking.
5. **Professional & Enterprise Services:** Client onboarding, appointment booking, document exchange, and client support workflows.

---

## 3. Account Hierarchy & Multi-Agent Workspace

### 3.1 Eligibility

You must be a legally recognized business entity or at least 18 years of age (or the legal age of majority in your jurisdiction) to establish an account.

### 3.2 Account Hierarchy & Role-Based Access Control (RBAC)

SmartShift CRM enforces strict multi-tenant isolation and role-based permissions:

- **Owner:** Full administrative authority over billing, organization deletion, ownership transfer, and all organization settings.
- **Admin:** Authority to invite/remove members, manage lead routing rules, configure Meta API credentials, approve broadcast campaigns, and manage social media connections.
- **Agent:** Operational access to manage assigned leads, conduct conversations within the inbox, move assigned deals, draft social media posts, and schedule appointments/visits.
- **Viewer:** Read-only access for reporting, audit, or observational purposes.

You are responsible for all activities that occur under your account and for ensuring that your team members comply with these Terms. You must safeguard all login credentials and immediately notify us of any unauthorized account access.

### 3.3 Anti-Poaching & Workload Protection

The Platform incorporates anti-poaching and atomic lead claiming rules to protect agent workflows. You agree not to attempt to circumvent or bypass these access control rules or compromise the integrity of lead assignment within your organization.

---

## 4. Meta Platform Terms & Messaging Compliance

A core component of the Service involves integration with Meta Platforms, Inc. ("Meta") technologies, including the **WhatsApp Business Cloud API**, **Meta Embedded Signup (v4)**, **Facebook Pages API**, and **Instagram Graph API**. Your use of these features is strictly subject to your ongoing compliance with Meta’s governing terms:

### 4.1 Strict Adherence to Meta Policies

You agree to comply with all applicable Meta policies, including without limitation:

- **[Meta Platform Terms](https://developers.facebook.com/terms)**
- **[WhatsApp Business Messaging Policy](https://www.whatsapp.com/legal/business-policy/)**
- **[WhatsApp Commerce Policy](https://www.whatsapp.com/legal/commerce-policy/)**
- **[Meta Developer Policies](https://developers.facebook.com/devpolicy/)**

### 4.2 The 24-Hour Customer Service Window

You acknowledge and agree to Meta's 24-hour service window rules enforced by the Platform:

- **Within 24 Hours:** Free-form text and media messages may only be sent to a user within 24 hours of that user's most recent inbound message.
- **Outside 24 Hours:** Proactive outbound messages sent outside the 24-hour window must strictly utilize **Meta-approved WhatsApp Message Templates** (`message_templates`).
- You agree not to attempt to evade, circumvent, or exploit the 24-hour session window.

### 4.3 Mandatory User Opt-In Consent (Anti-Spam)

- You represent and warrant that **you have obtained clear, verifiable, and affirmative opt-in consent** from every recipient before sending them proactive WhatsApp template messages, marketing announcements, promotional broadcasts, or automated notifications.
- Sending unsolicited promotional messages, unsolicited commercial communications, or bulk spam is strictly prohibited and constitutes a material breach of this Agreement.
- You must immediately honor all customer opt-out requests (e.g., when a lead replies `"STOP"`, `"UNSUBSCRIBE"`, or indicates they do not wish to be contacted).

### 4.4 WhatsApp Business Manager Billing & Direct Meta Fees

- Connecting your WhatsApp Business Account (WABA) via Embedded Signup requires you to link a valid payment method directly in **Meta WhatsApp Manager** (`business.facebook.com/wa/manage/home`).
- **You are solely responsible for all conversation charges, template message fees, or advertising costs levied directly by Meta.** SmartShift CRM is not responsible for any billing disputes, account holds, or messaging restrictions imposed by Meta due to billing defaults on your Meta account.

---

## 5. Specific Vertical Regulatory & Operating Terms

Depending on the vertical plugin or industry modules utilized by your organization, you agree to adhere to the corresponding regulatory standards:

### 5.1 Real Estate & Property Development

- **RERA Compliance:** You agree to input and verify authentic registration numbers (`rera_id`) for all commercial and residential projects listed or promoted through the Platform under the **Real Estate (Regulation and Development) Act, 2016 (RERA)** in India (or equivalent local laws).
- **Accurate Listings:** All property details—including carpet area, configurations, facing, amenities, possession dates, and pricing in Indian Rupees (₹ INR)—must be truthful and non-misleading.

### 5.2 Education, Coaching & EdTech

- **Academic Integrity:** All course descriptions, faculty credentials, syllabus coverage, and fee structures must be accurate. Misleading claims regarding guaranteed exam ranks or fraudulent job guarantees are strictly prohibited.
- **Parental Consent:** Where communications involve students who are minors (under 18 years of age), you warrant that proper parental or guardian consent has been obtained.

### 5.3 Solar & Clean Energy

- **Technical & Pricing Accuracy:** You agree to ensure that rooftop solar capacity feasibility, estimated power generation, and government subsidy calculations shared with clients are realistic and transparent.

### 5.4 Architecture, Interior Design & Contracting

- **Intellectual Property:** You warrant that all design portfolios, 3D renderings, and architectural drawings uploaded to the Platform are owned by your firm or licensed for promotional distribution.

---

## 6. Prohibited Use & Acceptable Use Policy

You agree **NOT** to use the Platform, or permit any third party to use the Platform, to:

- Transmit or upload any content that is unlawful, defamatory, harassing, deceptive, fraudulent, obscene, or racially offensive;
- Promote unauthorized multi-level marketing, predatory financial schemes, or illegal commercial transactions;
- Scrape, reverse-engineer, decompile, or disassemble any part of the Service, our source code, or our APIs;
- Attempt to bypass rate limits, probe system vulnerabilities, or disrupt infrastructure stability;
- Use our public REST API (`/api/v1`) or MCP Server in a manner that exceeds fair-usage quotas or circumvents account-scoped tenant isolation;
- Resell, sublicense, or white-label the Service to third parties without prior written authorization from us.

---

## 7. Customer Data, Content Ownership & Intellectual Property

### 7.1 Customer Ownership

As between you and us, **you retain all ownership, rights, and intellectual property in your Customer Data**—including lead databases, contact records, customer conversation histories, product/inventory catalogs, pricing sheets, and uploaded media files (images, PDFs, documents).

### 7.2 License to Operate the Service

You grant us a worldwide, non-exclusive, royalty-free, limited license to host, copy, process, transmit, and display Customer Data solely to the extent necessary to provide, maintain, support, and secure the Platform in accordance with these Terms and our [Privacy Policy](PRIVACY_POLICY.md).

### 7.3 AI Features & Knowledge Base

The Platform provides AI-assisted features (e.g., message draft suggestions, automated qualifier flows, and social media caption generation). You acknowledge that:

- Your Customer Data and internal knowledge base documents are processed securely via private API endpoints and **are NOT used to train public foundation models**.
- You are solely responsible for reviewing and approving all AI-generated drafts and captions before sending or publishing them to prospective clients or social media channels.

### 7.4 Platform Intellectual Property

The software, UI design, database schemas, trademarks, logos, documentation, and underlying algorithms of SmartShift CRM are and remain the exclusive property of [Company Name] and its licensors.

---

## 8. Third-Party Services & Dependency Disclaimer

The Service relies on external application programming interfaces and cloud infrastructure provided by third parties, notably **Meta Platforms, Inc.** (WhatsApp Cloud API, Graph API), **Supabase Inc.**, and third-party portal webhooks.

- We do not guarantee uninterrupted availability of third-party platforms.
- We are not liable for any service delays, message delivery failures, template rejections, or account suspensions resulting from Meta's platform actions, network outages, policy enforcement, or modifications to Meta's APIs.

---

## 9. Term, Suspension & Termination

### 9.1 Term

This Agreement commences on the date you first register an account or access the Service and continues until terminated by either party.

### 9.2 Termination by Customer

You may terminate your account at any time by ceasing all use of the Service and submitting an account closure request through your account settings or by contacting **support@[yourdomain.com]**.

### 9.3 Suspension or Termination for Cause

We reserve the right to suspend or immediately terminate your access to the Service without liability if:

1. You materially breach any provision of these Terms or our [Privacy Policy](PRIVACY_POLICY.md);
2. You violate the WhatsApp Business Messaging Policy or receive excessive user spam reports;
3. We are directed to do so by Meta or a governmental/regulatory authority; or
4. Continued provision of the Service poses an immediate security, operational, or legal risk.

### 9.4 Effect of Termination & Data Deletion

Upon termination:

- All active licenses and access permissions granted to you will immediately terminate.
- Stored Meta access tokens will be promptly deleted.
- You may request an export of your contacts and deal history within thirty (30) days of termination, after which your data will be permanently purged in accordance with our [User Data Deletion Instructions](DATA_DELETION_INSTRUCTIONS.md).

---

## 10. Disclaimers & Limitation of Liability

### 10.1 "As Is" Warranty Disclaimer

TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, THE SERVICE IS PROVIDED ON AN **"AS IS"** AND **"AS AVAILABLE"** BASIS, WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, STATUTORY, OR OTHERWISE, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT.

### 10.2 Limitation of Consequential Damages

IN NO EVENT SHALL [COMPANY NAME], ITS DIRECTORS, EMPLOYEES, PARTNERS, OR SUPPLIERS BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, PUNITIVE, OR EXEMPLARY DAMAGES, INCLUDING LOSS OF PROFITS, LOSS OF REVENUE, LOSS OF BUSINESS OPPORTUNITIES, LOSS OF GOODWILL, OR LOSS OF DATA, ARISING OUT OF OR IN CONNECTION WITH THE USE OF OR INABILITY TO USE THE SERVICE.

### 10.3 Cap on Liability

TO THE MAXIMUM EXTENT PERMITTED BY LAW, OUR TOTAL AGGREGATE LIABILITY ARISING OUT OF OR RELATING TO THIS AGREEMENT SHALL BE LIMITED TO THE GREATER OF: (A) THE TOTAL AMOUNT ACTUALLY PAID BY YOU TO US FOR THE SERVICE IN THE TWELVE (12) MONTHS PRECEDING THE EVENT GIVING RISE TO LIABILITY, OR (B) ₹10,000 INR (OR \$100 USD).

---

## 11. Indemnification

You agree to defend, indemnify, and hold harmless [Company Name], its affiliates, officers, directors, and employees from and against any claims, liabilities, damages, losses, and reasonable legal fees arising out of or in any way connected with:

1. Your violation of these Terms or applicable vertical laws (including real estate RERA regulations or educational disclosures);
2. Your violation of Meta’s Platform Terms or WhatsApp Business Messaging Policies;
3. Any spam, unsolicited messaging, or privacy claims initiated by recipients of communications sent through your account; or
4. Any business listing, property catalog, or customer qualification content created, uploaded, or transmitted by you.

---

## 12. Governing Law & Dispute Resolution

These Terms shall be governed by and construed in accordance with the laws of **[Jurisdiction / e.g., India / State of Karnataka / Applicable State]**, without regard to its conflict of law principles.

Any dispute, controversy, or claim arising out of or relating to this Agreement shall first be submitted to good-faith mutual negotiations. If unresolved within thirty (30) days, the dispute shall be subject to the exclusive jurisdiction of the competent courts located in **[City, State / e.g., Bengaluru, India]**.

---

## 13. Modifications to Terms

We reserve the right to revise or modify these Terms as we introduce new features, plugins, and vertical capabilities. When modifications occur, we will update the "Last Updated" date at the top of this document. Continued use of the Service following the posting of revised Terms constitutes your acceptance of the changes.

---

## 14. Contact Information

If you have questions, feedback, or legal notices concerning these Terms of Service, please contact us at:

- **Legal Team:** [Company / Legal Entity Name]
- **Email:** [legal@yourdomain.com]
- **Support:** [support@yourdomain.com]
- **Address:** [Full Physical Address, City, State, Postal Code, Country]
- **Phone:** [+91 XX XXXXXXXX]
