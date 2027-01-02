# wacrm — CRM Template for WhatsApp

> Self-hostable CRM template for WhatsApp® — shared inbox, contacts,
> sales pipelines, broadcasts, and no-code automations. Fork it, brand
> it, host it.

<p align="center">
  <a href="https://www.hostinger.com/web-apps-hosting?REFERRALCODE=WACRMHOST">
    <img src="./.github/assets/hostinger-deploy.png" alt="Ship your Node.js app in one click — Deploy to Hostinger" width="900">
  </a>
</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-violet.svg)](./LICENSE)
[![CI](https://github.com/ArnasDon/wacrm/actions/workflows/ci.yml/badge.svg)](https://github.com/ArnasDon/wacrm/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ecf8e?logo=supabase)](https://supabase.com)
[![Stars](https://img.shields.io/github/stars/ArnasDon/wacrm?style=social)](https://github.com/ArnasDon/wacrm/stargazers)

The marketing site and self-host docs live in a separate repo:
[ArnasDon/wacrm-site](https://github.com/ArnasDon/wacrm-site)
([wacrm.tech](https://wacrm.tech)). This repo is the product —
clone or fork it to run your own CRM.

## What you get out of the box

- **Shared inbox** on the official WhatsApp Business API — multiple
  agents working one number, per-conversation assignment, status, and
  notes.
- **Contacts + tags + custom fields**, CSV import, deduplication.
- **Sales pipelines** (Kanban) with deals linked to conversations.
- **Broadcasts** with Meta-approved templates, delivery + read
  tracking, per-recipient variable substitution.
- **No-code automations** — triggers on inbound messages, new
  contacts, keywords, or schedule; conditional branches, waits,
  tags, webhooks. Visual builder.
- **AI reply assistant** — bring your own OpenAI, Anthropic, or Gemini key
  (stored encrypted; no per-seat AI fee, your data stays yours).
  One-click AI-drafted replies in the inbox, plus an optional
  auto-reply bot with a per-conversation cap and clean human handoff.
  Add a **knowledge base** (FAQs, policies, product docs) and it
  answers from your own content — hybrid retrieval (Postgres full-text,
  or semantic pgvector when an embeddings key is set).
- **WhatsApp Embedded Signup v4 & Starter Templates** — 1-click Meta
  Embedded Signup onboarding with automatic template sync and starter
  template provisioning for new accounts, plus live webhook status
  tracking.
- **Portal & Lead Integrations** — stream leads from Indian real
  estate portals (`99acres`, `MagicBricks`, `Housing.com`, `NoBroker`,
  `JustDial`), custom webhooks (`POST`/`GET`), universal capture email
  (with Gmail forwarding verification capture), and native Meta Lead
  Ads (`leadgen`), automatically deduplicating and triggering lead
  routing/automations.
- **Real Estate Vertical Suite** — property inventory (`/properties`)
  with RERA compliance badging, ₹ INR formatting (`formatINR()`), EMI
  calculator, PDF cost sheets & brochures (`@react-pdf/renderer`), plus
  field site-visit scheduling (`/site-visits`) with T-24h/T-2h WhatsApp
  reminders and no-show recovery.
- **Social Media Marketing & Lead Ads** — connect Instagram Business
  and Facebook Pages (`/social-media`), 3-tier draft/approval/schedule
  workflow, property-attached captions, and cron-backed publishing.
- **Team Command Center & RBAC** — invite teammates by link, ranked
  role-based access (`owner` / `admin` / `agent` / `viewer` with
  dedicated growth-tool scoping), availability switching, round-robin
  routing, and Google Sign-In alongside email/password auth.
- **Super Admin & Commercial SaaS** — operator console (`/super-admin`)
  with live INR plan/trial catalog, Stripe billing & webhooks, runtime
  platform settings & AES-256-GCM encrypted secrets, kill-switches, and
  compliance audit trails.
- **Real-time dashboard** — response times, daily volume, pipeline
  value, Lead Source ROI, and cross-module activity feed.
- **Account management** — email, password, avatar, global sign-out.
- **Public REST API** (`/api/v1`) with scoped, revocable API keys —
  build your own automations on top of your CRM. See
  [docs/public-api.md](./docs/public-api.md).
- **MCP server** — drive your CRM from Claude, Cursor, and other AI
  assistants over the [Model Context Protocol](https://modelcontextprotocol.io).
  Read-only by default, opt-in writes. See [docs/mcp.md](./docs/mcp.md)
  (server in [`mcp-server/`](./mcp-server)).

## Why fork this?

This is a **template**, not a product. Forking means you get:

- **Full ownership** — your code, your Supabase project, your domain,
  your data. No SaaS lock-in, no seat pricing, no trust dance.
- **Full customisation** — add the fields your team needs, remove the
  modules you don't, redesign anything. The stack is boring on
  purpose (Next.js + Supabase + Tailwind) so the learning curve is
  short.
- **Container-ready out of the box** — Multi-stage `Dockerfile`, `docker-compose.yml`, and GitHub Actions CD (`.github/workflows/deploy.yml`) targeting single-node VPS hosts (such as Oracle Cloud Always Free Ampere A1 in Mumbai/Hyderabad or any Linux Docker VPS).
  ([See `docs/docker.md` ↓](./docs/docker.md))
- **Real security primitives** — token encryption (AES-256-GCM), RLS
  on every table, HMAC-verified webhooks, CSP, rate limiting, CI
  typecheck/build on every PR.

Not a framework. Not an SDK. A concrete, working CRM you can stand up
in an afternoon and make yours.

## Quick start

```bash
# Fork on GitHub first: https://github.com/ArnasDon/wacrm → Fork
git clone https://github.com/<your-username>/wacrm.git
cd wacrm
npm install
cp .env.local.example .env.local   # fill in Supabase + Meta creds
npm run dev
```

Open <http://localhost:3000>. You'll be redirected to `/login` (or
`/dashboard` if already signed in).

The UI ships in English and Hindi (`हिन्दी`) — set
`NEXT_PUBLIC_APP_LOCALE` to `en` or `hi` in `.env.local`
(catalogues live in `messages/`).

Prefer containers? See [docs/docker.md](./docs/docker.md) for the
Dockerfile + Docker Compose setup.

## 🚀 Deploy on Docker / VPS (Primary Pilot Target)

The primary production deployment target is **Docker (`output: 'standalone'`) on a single Linux VPS** (e.g. Oracle Cloud Always Free Ampere A1 in Mumbai/Hyderabad, or a 2–4 GB KVM VPS) paired with **Managed Supabase**.

Why Docker/VPS is the default over serverless:

- In-memory per-key rate limiting (`src/lib/rate-limit.ts`) and TTL plan/status caches work across all requests without requiring Redis.
- Long-running `after()` broadcast and webhook fan-outs (`maxDuration = 300`) run inside a persistent Node server without serverless timeout walls.
- All 6 sub-daily and daily cron endpoints run cleanly from host `crontab` via `scripts/cron-ping.sh`.

Follow **[docs/docker.md](./docs/docker.md)** for the `docker compose --env-file .env.local up --build -d` setup, multi-arch GHCR CD pipeline (`.github/workflows/deploy.yml`), TLS reverse proxy, and `crontab` entries.

> _Alternative: Next.js also runs on Vercel Pro (`vercel.json`) if you replace `src/lib/rate-limit.ts` with Upstash Redis for cross-instance rate limiting._

## Documentation

Full self-host documentation — Supabase migrations, WhatsApp Business
API config, and production deploy — lives at
**[wacrm.tech/docs](https://wacrm.tech/docs)**
(source: [ArnasDon/wacrm-site](https://github.com/ArnasDon/wacrm-site)).

Key pages:

- [Getting started](https://wacrm.tech/docs/getting-started)
- [Supabase setup](https://wacrm.tech/docs/supabase-setup)
- [WhatsApp setup](https://wacrm.tech/docs/whatsapp-setup)
- [Environment variables](https://wacrm.tech/docs/environment-variables)
- [Deploy on Hostinger](https://wacrm.tech/docs/deployment-hostinger)
- [Architecture](https://wacrm.tech/docs/architecture)
- [Troubleshooting](https://wacrm.tech/docs/troubleshooting)
- [Real Estate Onboarding & WhatsApp Setup Guide](./docs/REAL_ESTATE_ONBOARDING_AND_WHATSAPP_SETUP_GUIDE.md)
  — complete customer and developer guide for onboarding real estate businesses (zero-Meta vs migration from mobile app/BSP)
- [Infrastructure Capacity & Commercial Scaling Guide](./docs/SCALING_CAPACITY_AND_COST_MANAGEMENT_GUIDE.md)
  — free/hobby tier capacity modeling, warning thresholds, and staged roadmap for commercial scale (20 to 100+ teams)
- [WhatsApp connection troubleshooting](./docs/whatsapp-connection-troubleshooting.md)
  — what each "Save Configuration" error means, and the Meta code /
  trace id to quote to Meta support
- [Several WABAs on one deployment](./docs/multi-waba.md) — one Meta
  App or several; how `META_APP_SECRET` takes a comma-separated list
- [Meta Setup Cheatsheet](./docs/wacrm-meta-setup-cheatsheet.md) —
  app configuration IDs, callback URLs, and Meta App Review checklist
- [Meta Compliance Legal Templates](./docs/meta-compliance/README.md) —
  Privacy Policy, Terms of Service, and User Data Deletion docs

## Stack

- **App** — Next.js 16 (App Router), React 19, TypeScript, Tailwind v4.
- **Data** — Supabase (Postgres + Auth + Storage + RLS).
- **WhatsApp** — Meta Cloud API (official WhatsApp Business API).

## Contributing

This is a template, not a collaborative product — the expected flow is
fork → customise → deploy, **not** upstream contribution. Bug reports
and security issues are welcome; feature PRs often belong in your fork
rather than here. Details in
[`CONTRIBUTING.md`](./CONTRIBUTING.md) and
[`.github/SECURITY.md`](./.github/SECURITY.md).

## License

[MIT](./LICENSE). Fork it, brand it, host it.
