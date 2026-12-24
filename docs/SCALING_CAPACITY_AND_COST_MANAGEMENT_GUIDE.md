# Infrastructure Capacity, Free-Tier Operating Limits & Commercial Scaling Guide

This guide provides an engineering and business blueprint for running and scaling the **WACRM Real Estate vertical platform**. It details:

1. **Current Safe Capacity on Free/Hobby Tiers:** How many real estate teams, agents, leads, and messages the system can handle for **$0/month**.
2. **Commercial Scaling Roadmap:** The exact triggers, architecture updates, and cost-management practices required when transitioning from initial onboarding to commercial scale.

---

## Part 1: Current Project Capacity on Free & Hobby Tiers

Thanks to the production optimizations implemented (dropping `member_presence` from PostgreSQL CDC, PostgREST query batching, and pg_cron throttling), the platform runs smoothly within managed free tiers.

### 1. High-Level Capacity Snapshot

| Metric                                      |    Safe Operating Limit (100% Free Tiers)    | Notes                                                                                                              |
| :------------------------------------------ | :------------------------------------------: | :----------------------------------------------------------------------------------------------------------------- |
| **Active Real Estate Businesses (Tenants)** |               **3 to 5 teams**               | RLS multi-tenant database partitions data securely.                                                                |
| **Team Size per Business**                  |         **5 to 15 agents / admins**          | Total of **25 to 60 active dashboard users** across all accounts.                                                  |
| **Simultaneous Online Agents**              |        **Up to 200 concurrent users**        | Bound by Supabase Realtime WebSocket client limit.                                                                 |
| **Total Leads & Contacts**                  |       **~150,000 to 200,000 contacts**       | Bound by Supabase 500 MB database disk storage.                                                                    |
| **Media Attachments (Brochures / Images)**  |          **~1,500 to 2,000 files**           | Bound by Supabase 1 GB Storage with client-side compression ($\le$ 1.5 MB).                                        |
| **Free WhatsApp Conversations**             | **1,000 free service chats / mo / business** | Meta provides 1,000 customer-initiated service chats free per WABA each month.                                     |
| **Monthly Infrastructure Hosting Cost**     |              **$0.00 / month**               | Runs on Oracle Cloud Always Free Ampere A1 (Docker/VPS) + Supabase Free + host `crontab` (`scripts/cron-ping.sh`). |

---

### 2. Technology-by-Technology Breakdown & Quotas

#### A. Supabase PostgreSQL Database (Free Tier)

- **Quota:** 500 MB database disk space, 60 direct connections, 50,000 Monthly Active Users (Auth).
- **Data Modeling & Storage Footprint:**
  - Standard text lead/contact row: ~0.8 KB
  - Deal + Pipeline Stage row: ~0.5 KB
  - WhatsApp chat message row: ~0.4 KB
  - Site visit record: ~0.6 KB
  - Total per active customer thread: ~2.5 KB to 3.5 KB.
- **Safe Working Capacity:** 500 MB safely accommodates **~150,000 to 200,000 records** before needing an upgrade.
- **Auto-Pause Protection:** Supabase pauses free-tier databases after 7 days of zero activity. Because cron jobs (`/api/cron/*`) ping the database multiple times daily, active databases will **never** pause.

#### B. Supabase Realtime (WebSockets)

- **Quota:** 200 concurrent client connections, 2,000,000 messages/month.
- **Why It is Safe Now:**
  > [!IMPORTANT]
  > Previously, 50 agents heartbeating every 30 seconds via PostgreSQL CDC generated **216 million broadcast messages/month**, violating the free tier in hours.
  > Under the Phase 1 optimization, `member_presence` was removed from PostgreSQL CDC, and status was switched to ephemeral in-memory Realtime channels. Live presence now consumes **0 database CDC events**.
- **Realtime Capacity:** 5 teams generating ~10,000 to 30,000 chat messages/month will use **under 5%** of the 2M free quota.

#### C. Supabase Storage (`chat-media`, `social-media`, `profile-avatars`)

- **Quota:** 1 GB file storage, 2 GB egress bandwidth/month.
- **Cost Protections:**
  1. `compressImageIfNeeded()` in `@/lib/storage/upload-media.ts` automatically compresses photos larger than 1.5 MB to 1080p WebP/JPEG in the browser before uploading.
  2. `cleanContactMedia()` automatically purges associated attachments from `chat-media` whenever contacts are deleted (single or bulk delete).
- **Safe Working Capacity:** Holds **1,500 to 2,000 property images, floor plans, and PDF brochures**.

#### D. Supabase Edge Functions & pg_cron

- **Quota:** 500,000 function invocations/month.
- **Cost Protections:**
  - `social-post-scheduler` was optimized from 1-minute execution to 5-minute execution (`*/5 * * * *`).
  - At 5-minute intervals: $12 \text{ invocations/hour} \times 24 \times 30 = \mathbf{8,640 \text{ invocations/month}}$ (**1.7% of the free quota**).

#### E. Next.js Web Application (Docker on Single VPS — Primary Pilot Target)

- **Recommended Free/Pilot Target:** **Oracle Cloud Always Free Ampere A1** (`2 OCPUs, 12 GB RAM, 10 TB egress` in Mumbai/Hyderabad) running the multi-stage `Dockerfile` (`output: 'standalone'`), or a 2–4 GB Linux KVM VPS.
- **Why Docker/VPS over Vercel Hobby:**
  1. Vercel Hobby prohibits commercial SaaS usage and rejects sub-daily crons in `vercel.json` (`*/5`, `*/15`, `0 *`).
  2. `src/lib/rate-limit.ts` uses an in-memory `Map` designed for a single Node process (no Redis required).
  3. Long-running `after()` broadcast/webhook fan-outs (`maxDuration = 300`) complete reliably inside the container.
- **Cron Scheduling:** Configure host `crontab` via `scripts/cron-ping.sh` (or an external pinger with `x-cron-secret: <CRON_SECRET>`) for all 6 endpoints (`/api/cron/social-posts`, `/api/automations/cron`, `/api/flows/cron`, `/api/cron/site-visits`, `/api/cron/stale-leads`, `/api/cron/weekly-report`). See [docs/docker.md](./docker.md).

#### F. Meta WhatsApp Cloud API

- **Service Conversations (Customer-Initiated):**
  - Meta gives **1,000 free service conversations per month** per WhatsApp Business Account (WABA).
  - Any customer responding to Facebook ads, property QR codes, or website buttons who messages the business can be served for free within 24 hours.
- **Outbound Broadcasts & Templates:**
  - Marketing broadcasts: ~₹0.80 to ₹0.88 / chat.
  - Utility alerts (Site visit confirmations): ~₹0.12 to ₹0.35 / chat.
  - **Billing Strategy:** Have the client add their business credit/debit card directly inside Meta Business Manager. Meta bills them directly, keeping your platform costs at **$0**.

---

### 3. Safe Operating Boundaries (Warning Signals)

Monitor your Supabase Dashboard metrics. Prepare to upgrade when reaching any of these thresholds:

| Metric                        | Free Tier Cap | Warning Threshold (Plan Upgrade)           |
| :---------------------------- | :------------ | :----------------------------------------- |
| **PostgreSQL Disk**           | 500 MB        | $\ge$ 400 MB (80%)                         |
| **Storage Usage**             | 1 GB          | $\ge$ 800 MB (80%)                         |
| **Concurrent Agents**         | 200 clients   | $\ge$ 150 peak simultaneous dashboard tabs |
| **Monthly Realtime Messages** | 2,000,000     | $\ge$ 1,500,000 messages                   |

---

## Part 2: Commercial Scale & Future Architecture Roadmap

When you expand past 5 real estate teams or land enterprise property developers with 50+ sales agents, transition to **Stage 2 (Commercial Scale)**.

```
┌────────────────────────────────────────────────────────────────────────┐
│                   STAGE 2: COMMERCIAL SCALE ARCHITECTURE               │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Frontend & API : Docker VPS (2–4 GB / OCI A1) or Vercel Pro ($20/mo)│
│ 2. Database/Auth  : Supabase Pro ($25/mo) - 8GB DB, 100GB Storage      │
│ 3. Connection Pool: Supavisor Transaction Pooler (Port 6543)           │
│ 4. Media Caching  : Cloudflare Free CDN Caching on /storage/v1/object   │
│ 5. WhatsApp API   : Direct Meta Card Billing or Pre-paid Wallet        │
│ 6. Background Jobs: Host crontab (`scripts/cron-ping.sh`) / external   │
├────────────────────────────────────────────────────────────────────────┤
│ TOTAL PLATFORM INFRASTRUCTURE COST: ~$25–45 / month (Serves 20–100 teams) │
└────────────────────────────────────────────────────────────────────────┘
```

---

### 1. Stage 2 Upgrades (20 to 100 Real Estate Teams)

#### Step 1: Upgrade Supabase to Pro ($25/month)

- **Included Capacity:**
  - Database disk expands from 500 MB to **8 GB** (scales up automatically at $0.125/GB).
  - Storage expands from 1 GB to **100 GB** (holds ~150,000 property images and PDFs).
  - Realtime expands from 200 to **500 concurrent connections** and **5 million messages/month**.
  - **Daily automated backups** with 7-day point-in-time recovery.
  - Eliminates all auto-pause behavior permanently.

#### Step 2: Enable Supavisor Connection Pooling

- **Why It Matters:** When a developer sends a broadcast to 5,000 contacts, Meta sends thousands of delivery/read status webhooks back into Next.js in seconds.
- **Configuration:** In `.env.production`, point `DATABASE_URL` to Supabase port `6543` (Transaction Mode) rather than `5432` (Session Mode).
- **Benefit:** Allows 1,000+ bursty serverless API routes to share 15–30 Postgres connections without connection pool exhaustion.

#### Step 3: Upgrade Vercel to Pro ($20/month)

- Enables **native sub-hourly Vercel Crons** directly from `vercel.json` without external pingers.
- Expands serverless function execution timeout from 10 seconds to **60 seconds**, ensuring batch sync operations or large CSV imports never time out.
- Expands bandwidth to **1 TB/month**.

---

### 2. Stage 3 Upgrades: Enterprise Scale (100+ Teams / 500,000+ Daily Messages)

When operations reach high volume (e.g., nationwide real estate syndicates sending hundreds of thousands of property notifications daily):

#### 1. Decouple the Outbound Broadcast Queue (Redis + BullMQ)

- **Problem:** Sending 50,000 WhatsApp messages sequentially within Next.js API routes will exceed serverless timeouts and can hit Meta's 80 msg/sec rate limit.
- **Solution:**
  - Introduce an **Upstash Serverless Redis** instance (~$10/month) or Amazon SQS.
  - When an admin triggers a broadcast, the Next.js route pushes lead IDs into a Redis queue in 200ms and returns `202 Accepted`.
  - A small containerized background worker (e.g. Node.js on Railway/Render for $7/mo) drains the queue at a controlled 50–70 messages/second, handling Meta rate limits and retries gracefully.

#### 2. Media CDN Offloading via Cloudflare

- Real estate platforms are heavy on property brochures, project videos, and 4K images.
- Place a **Cloudflare CDN** zone in front of Supabase Storage (`/storage/v1/object/public/*`).
- Cache images and brochures at the edge for 30 days (`Cache-Control: public, max-age=2592000`).
- **Cost Impact:** Reduces Supabase storage egress transfer by **95%**, keeping bandwidth costs near zero.

---

### 3. Media Storage Architectural Evaluation (Supabase vs Cloudflare R2 vs Firebase)

A common scaling dilemma is whether to replace Supabase Storage with external object storage (Cloudflare R2, Firebase Storage, or AWS S3).

#### Comparative Analysis for WACRM

| Feature / Metric            |          **Supabase Storage** _(Recommended)_           |                         **Cloudflare R2**                          |                  **Firebase Storage**                  |
| :-------------------------- | :-----------------------------------------------------: | :----------------------------------------------------------------: | :----------------------------------------------------: |
| **Auth & Multi-Tenancy**    | **Native PostgreSQL RLS** (Automatic account isolation) |             Custom presigned URLs / manual auth needed             | **Dual-Auth Conflict** (Requires Firebase Auth tokens) |
| **Code Changes Required**   |    **0 lines** (Already built, integrated & tested)     | **Complete rewrite** of uploaders, lightboxes, and webhook mirrors |   **Complete rewrite** + custom token-minting bridge   |
| **Free Tier Storage**       |                        1 GB free                        |                             10 GB free                             |                       5 GB free                        |
| **Egress (Bandwidth) Cost** |              $0.09 / GB (after 2 GB free)               |                   **$0.00 / GB (Free forever)**                    |              $0.12 / GB (after 1 GB/day)               |
| **Paid Tier Storage Cost**  |                   $0.021 / GB / month                   |                        $0.015 / GB / month                         |                  $0.026 / GB / month                   |
| **Architecture Fit**        |                 **10 / 10 (Seamless)**                  |             **6 / 10 (High dev & maintenance effort)**             |     **2 / 10 (Vendor fragmentation & auth drift)**     |

#### Why Supabase Storage is the Optimal Fit for WACRM

1. **Database-Kernel Multi-Tenancy (Row-Level Security):**
   In migrations `020`, `023`, `039`, and `132`, WACRM secures buckets using PostgreSQL RLS policies directly on `storage.objects`:
   ```sql
   CREATE POLICY "Users can upload media to own account folder"
     ON storage.objects FOR INSERT
     WITH CHECK (bucket_id = 'chat-media' AND name LIKE 'account-' || get_user_account_id() || '/%');
   ```
   Browser uploads go directly to the bucket via the user's Supabase Auth session token. PostgreSQL automatically guarantees that Agent X cannot upload, view, or tamper with Agency Y's media files without needing custom presigned URL API routes.
2. **Inbound WhatsApp Webhook Mirroring:**
   Meta's media download URLs expire after 5 minutes. The webhook worker (`@/lib/whatsapp/mirror-inbound-media.ts`) mirrors incoming photos, voice notes, and documents directly to `chat-media` using `supabaseAdmin.storage`. Introducing an external service would require managing duplicate SDKs, credentials, and error handlers inside the webhook engine.
3. **Automated Lifecycle Purging:**
   The `cleanContactMedia()` helper (`@/lib/storage/upload-media.ts`) is already wired into contact deletion (`handleDelete` and `handleBulkDelete`), automatically removing orphaned media files from Supabase Storage when contacts are removed.

#### The "Best of Both Worlds" Hybrid Strategy: Supabase Storage + Cloudflare Edge CDN

Instead of replacing Supabase with Cloudflare R2, use **Cloudflare as a Caching Proxy (CDN)** in front of Supabase Storage:

```
┌─────────────┐        ┌──────────────────────────┐        ┌──────────────────────────┐
│ Lead / Meta │  ───>  │  Cloudflare Edge CDN     │  ───>  │  Supabase Storage (S3)   │
│ Client App  │        │  (Cached: 0 egress fees) │ (MISS) │  (Stored with Postgres)  │
└─────────────┘        └──────────────────────────┘        └──────────────────────────┘
```

1. Keep your media stored in Supabase Storage with full PostgreSQL RLS security.
2. Point a free Cloudflare CDN zone at your public storage domain (`/storage/v1/object/public/*`) with a Cache Rule (`Cache Everything`, edge TTL: 30 days).
3. The first time a property brochure or floor plan is sent, Supabase serves it once. All subsequent views by leads, agents, or Meta are served directly from Cloudflare’s edge cache for **$0 egress fees**.
4. You get **Cloudflare's zero-cost bandwidth** combined with **Supabase's zero-code RLS security**.

---

### 4. Unit Economics & Monetization Framework

To ensure the CRM remains profitable as you onboard real estate businesses:

#### A. Multi-Tenant Pricing Structure

| Tier                       | Target Client                               |   Recommended Pricing   |   Margin    |
| :------------------------- | :------------------------------------------ | :---------------------: | :---------: |
| **Starter Brokerage**      | 1–3 Agents, up to 2,000 leads               |  **₹2,499 / mo** ($30)  | ~90% margin |
| **Growth Agency**          | 4–10 Agents, up to 10,000 leads, AI Bot     |  **₹5,999 / mo** ($75)  | ~85% margin |
| **Developer / Enterprise** | Unlimited Agents, Portals, Custom Pipelines | **₹14,999 / mo** ($180) | ~80% margin |

#### B. WhatsApp Conversation Cost Management

Choose between two customer billing models:

1. **Direct Card Model (Recommended for Start):**
   - The business enters their payment card in Meta Business Manager.
   - Meta charges them directly for WhatsApp usage.
   - You charge a flat monthly SaaS software fee. **Your platform bears 0% credit risk.**
2. **Pre-Funded Wallet Model (Advanced):**
   - The business tops up a WhatsApp balance in WACRM (e.g., ₹5,000).
   - Your system deducts ₹0.95 per marketing message (Meta cost ₹0.80 $\rightarrow$ **₹0.15 profit margin per message sent**).

#### C. AI Auto-Reply Cost Governance

- When enabling AI auto-reply (via OpenAI `gpt-4o-mini`), each conversation turn costs ~₹0.02.
- Set a monthly cap per tenant (e.g., 2,500 AI turns included; ₹0.05/turn thereafter).
- Use deterministic visual **Flows** (`/flows`) for standard qualification questions (budget, location preference) which cost **₹0.00 in AI tokens**.

---

### 4. Summary Checklist for Scaling

```
[ ] Current (0–5 Teams)     : Oracle Cloud Always Free A1 (Docker/VPS) + Supabase Free + crontab ($0/mo)
[ ] Growth (5–20 Teams)     : Supabase Pro ($25/mo) + Docker VPS ($0–$10/mo)
[ ] Commercial (20–100 Teams): Supabase Pro ($25/mo) + Supavisor (Port 6543) + 4 GB VPS (or Vercel Pro + Upstash Redis)
[ ] High-Volume (100+ Teams): Add Upstash Redis / BullMQ for async broadcast queue + Cloudflare CDN
```
