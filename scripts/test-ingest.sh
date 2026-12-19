#!/usr/bin/env bash
set -euo pipefail

# Load INGEST_API_KEY from .env.local if not already set in the environment
if [ -z "${INGEST_API_KEY:-}" ] && [ -f ".env.local" ]; then
  INGEST_API_KEY="$(grep -E '^INGEST_API_KEY=' .env.local | head -n 1 | cut -d '=' -f 2- | tr -d '\r"' | xargs || true)"
fi

BASE_URL="${BASE_URL:-http://localhost:3000}"
ENDPOINT="${BASE_URL}/api/ingest/health"

if [ -z "${INGEST_API_KEY:-}" ]; then
  echo "Error: INGEST_API_KEY is not set. Add it to .env.local or pass INGEST_API_KEY=... before running."
  exit 1
fi

echo "1) Verifying unauthorized request is rejected (expect HTTP 401)..."
UNAUTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${ENDPOINT}" \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-12-18","steps":8420}')
echo "   -> HTTP ${UNAUTH_STATUS}"
if [ "${UNAUTH_STATUS}" != "401" ]; then
  echo "Expected HTTP 401 for missing Bearer token, got ${UNAUTH_STATUS}"
  exit 1
fi

echo "2) Posting sample health payload to ${ENDPOINT}..."
RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "${ENDPOINT}" \
  -H "Authorization: Bearer ${INGEST_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "date": "2026-12-18",
    "steps": 8420,
    "active_calories": 540,
    "sleep_minutes": 435,
    "resting_hr": 56
  }')

BODY=$(echo "${RESPONSE}" | sed -e 's/HTTP_STATUS\:.*//g')
STATUS=$(echo "${RESPONSE}" | tr -d '\n' | sed -e 's/.*HTTP_STATUS://')

echo "   -> HTTP ${STATUS}"
echo "   -> Response: ${BODY}"

if [ "${STATUS}" != "200" ]; then
  exit 1
fi
