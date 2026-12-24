#!/usr/bin/env bash
# Trigger a scheduled CRM endpoint on the local/VPS Docker container.
# Usage from crontab:
#   */5  * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/social-posts
#   */15 * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/automations/cron
#   */15 * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/flows/cron
#   0    * * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/site-visits
#   0    3 * * * /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/stale-leads
#   0    3 * * 1 /home/ubuntu/wacrm/scripts/cron-ping.sh /api/cron/weekly-report
set -euo pipefail

ENDPOINT="${1:-}"
if [ -z "$ENDPOINT" ]; then
  echo "Usage: $0 <endpoint-path>" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/.env.local}"
BASE_URL="${CRON_BASE_URL:-http://127.0.0.1:3000}"

if [ -f "$ENV_FILE" ]; then
  # Read CRON_SECRET or AUTOMATION_CRON_SECRET without exporting full env
  CRON_TOKEN="$(grep -E '^(CRON_SECRET|AUTOMATION_CRON_SECRET)=' "$ENV_FILE" | head -n 1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true)"
else
  CRON_TOKEN="${CRON_SECRET:-${AUTOMATION_CRON_SECRET:-}}"
fi

if [ -z "${CRON_TOKEN:-}" ]; then
  echo "CRON_SECRET / AUTOMATION_CRON_SECRET not set" >&2
  exit 1
fi

curl -fsS --max-time 60 \
  -H "Authorization: Bearer ${CRON_TOKEN}" \
  "${BASE_URL}${ENDPOINT}" >/dev/null

