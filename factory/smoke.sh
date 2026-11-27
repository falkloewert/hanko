#!/usr/bin/env bash
# Smoke check of the factory sandbox from the host: seed reset, app page, a passcode login flow through
# the Hanko flow API up to the passcode mail in Mailpit (database, flow API and SMTP in one go).
# Uses its own seed user (smoke@factory.local): the passcode rate limiter counts per user.
set -euo pipefail

HANKO="http://127.0.0.1:${FACTORY_HANKO_PORT:-18000}"
WEB="http://127.0.0.1:${FACTORY_WEB_PORT:-18888}"
MAIL="http://127.0.0.1:${FACTORY_MAIL_PORT:-18025}"
die() { echo "smoke: $*" >&2; exit 1; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1]))" "$1"; }

# seed-reset has no host port: reset from inside the sandbox (COMPOSE_PROJECT_NAME of the run).
docker compose -f docker-compose.factory.yml exec -T seed-reset \
  wget -q -O /dev/null --post-data= http://127.0.0.1:8090/reset || die "seed reset failed"
curl -sSf -X DELETE "$MAIL/api/v1/messages" >/dev/null || die "could not clear Mailpit"

curl -sSf "$WEB/" | grep -q "hanko-auth" || die "quickstart page has no <hanko-auth>"

# Flow API: every action posts {"input_data": ..., "csrf_token": <token of the last response>} to its href.
act() { # <response json> <action name> <input_data json>
  local href csrf
  href="$(json "d['actions']['$2']['href']" <<< "$1")" || die "no action $2 in: ${1:0:300}"
  csrf="$(json "d['csrf_token']" <<< "$1")"
  curl -sS -X POST -H 'content-type: application/json' \
    -d "{\"input_data\":$3,\"csrf_token\":\"$csrf\"}" "$HANKO$href" || die "action $2 failed"
}
flow="$(curl -sSf -X POST -H 'content-type: application/json' "$HANKO/login")" || die "POST /login failed"
flow="$(act "$flow" register_client_capabilities '{"webauthn_available":false,"webauthn_conditional_mediation_available":false,"webauthn_platform_authenticator_available":false}')"
step="$(act "$flow" continue_with_login_identifier '{"email":"smoke@factory.local"}')"
state="$(json 'd["name"]' <<< "$step")"
[ "$state" = "passcode_confirmation" ] || die "expected passcode_confirmation, got: ${step:0:300}"
# A second run inside the passcode rate limit window (1 per 5m30s, kept in the backend's memory) gets no
# new mail: that is the configured behavior, not a failure.
if [ "$(json "(d.get('error') or {}).get('code', '')" <<< "$step")" = "rate_limit_exceeded" ]; then
  echo "smoke: ok (app page, login flow to passcode_confirmation; passcode rate limited, run again after 5m30s for the mail check)"
  exit 0
fi

for _ in $(seq 1 20); do
  count="$(curl -sSf "$MAIL/api/v1/messages" | json 'd["total"]')"
  [ "$count" -ge 1 ] && break
  sleep 0.5
done
[ "${count:-0}" -ge 1 ] || die "no passcode mail in Mailpit"
curl -sSf "$MAIL/api/v1/messages" | json 'd["messages"][0]["To"][0]["Address"]' | grep -qx smoke@factory.local \
  || die "passcode mail did not go to smoke@factory.local"

echo "smoke: ok (app page, login flow to passcode_confirmation, passcode mail in Mailpit)"
