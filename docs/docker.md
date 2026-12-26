# Running with Docker

The repo ships a multi-stage `Dockerfile` (Next.js standalone output,
runs as a non-root user) and a `docker-compose.yml` with a single
`app` service. Supabase is external — point the app at your hosted
(or self-hosted) Supabase project via env vars; no database container
is included.

## Quick start

1. Copy the env template and fill it in:

   ```bash
   cp .env.local.example .env.local
   ```

2. Build and start (the `--env-file` flag is required — Compose only
   reads `.env` by default for `${VAR}` substitution, and this project
   keeps its config in `.env.local`):

   ```bash
   docker compose --env-file .env.local up --build -d
   ```

3. The app is served on [http://localhost:3000](http://localhost:3000)
   (publish it elsewhere with `HOST_PORT=8080` in `.env.local`).

> Use `HOST_PORT`, not `PORT`, to move the published port. `PORT` is
> what the server listens on _inside_ the container, and `env_file`
> would inject it there — leaving the app on a port the mapping and
> the healthcheck don't target. Compose pins it to 3000 for that
> reason.

## Build-time vs runtime variables

- `NEXT_PUBLIC_*` variables are **inlined into the client bundle at
  build time**. They are passed as Docker build args by
  `docker-compose.yml`. If you change any of them, rebuild:
  `docker compose --env-file .env.local up --build -d`. This includes
  `NEXT_PUBLIC_APP_LOCALE` (`en | ko | pt | es`), so the UI language is
  fixed per image.
- Everything else (`SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`,
  `META_APP_SECRET`, …) is read at **runtime** from `.env.local` via
  `env_file` and is never baked into the image — safe to change with
  just a container restart.

## Plain Docker (no Compose)

```bash
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key \
  -t wacrm .

docker run -d --env-file .env.local -e PORT=3000 -p 3000:3000 wacrm
```

## Notes

- Database migrations under `supabase/` are **not** run by the
  container — apply them with the Supabase CLI as described in the
  README.
- Received attachments are copied into the `chat-media` Supabase
  Storage bucket, because Meta deletes media roughly 30 days after it
  arrives and the copy is the only thing that outlives that. It grows
  with inbound volume, so it's worth watching your project's storage
  quota. Turn it off per account under Settings → WhatsApp →
  Attachment Storage; attachments received while it's off become
  unviewable once Meta drops them. Files over 16 MB (the bucket's
  limit) are never copied.
- Nothing inside the container is scheduled automatically. On your VPS (e.g. Oracle Cloud Always Free Ampere A1), add all 6 cron endpoints to the host's `crontab -e` using `scripts/cron-ping.sh` (which reads `CRON_SECRET` / `AUTOMATION_CRON_SECRET` from `.env.local` and sends `Authorization: Bearer ...`):

  ```cron
  */5  * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/social-posts
  */15 * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/automations/cron
  */15 * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/flows/cron
  0    * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/site-visits
  0    3 * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/stale-leads
  0    3 * * 1 /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/weekly-report
  ```

  (Alternatively, ping the public HTTPS endpoints from an external scheduler such as `cron-job.org` with header `x-cron-secret: <CRON_SECRET>`.)

- The container's `healthcheck` probes `GET /api/health` every 30s (`200` when DB-connected).
- Put **Caddy** (or Nginx) in front of `127.0.0.1:3000` for automatic Let's Encrypt TLS—Meta WhatsApp Cloud API webhooks and OAuth callbacks require HTTPS.
