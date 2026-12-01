#!/usr/bin/env bash
# Evidence kit config of the Hanko fork (kit reference: factory/evidence/README.md).

PROJECT_PREFIX=hanko
COMPOSE_FILE=docker-compose.factory.yml
BASE_BRANCHES=main
APP_URL=http://web:8080
# Mailpit is the "third party" here: the SMTP server every passcode goes through. Its page lists the mails.
MOCK_URL=http://mailpit:8025
APP_PORT_VAR=FACTORY_WEB_PORT
MOCK_PORT_VAR=FACTORY_MAIL_PORT
# The page talks to the Hanko API and loads hanko-elements from their own services.
ALLOWED_ORIGINS="http://hanko:8000; http://elements"

# Database back to factory/seed.sql (kit seed-reset), all mails gone.
RESET_REQUESTS="POST http://seed-reset:8090/reset; DELETE $MOCK_URL/api/v1/messages"

# go test in the "unit" service (factory/unit/Dockerfile: suites get their databases on "testdb").
# go test -json, converted to TAP lines ("ok N - package/Test" / "not ok" / "# SKIP").
UNIT_RUNNER=service
UNIT_SERVICE=unit
UNIT_LABEL="Go tests (go test ./...)"
UNIT_CMD='go test -json ./... >/tmp/gotest.json 2>&1; rc=$?; factory-gotest-tap </tmp/gotest.json; exit $rc'
SMOKE_CMD="factory/smoke.sh"

ENVIRONMENT_DESC='Hanko `hanko` + hanko-elements `elements` + quickstart `web` + PostgreSQL `db` + Mailpit `mailpit` (SMTP), no internet'

SCOPE_VERIFICATION_RE='(^|[\/._-])(tests?|__tests__|specs?|mocks?|e2e|evidence|fixtures?)([\/._-]|$)|_test\.go$|docker-compose|run-evidence\.sh|smoke\.sh'
SCOPE_SENSITIVE_RE='(^|[\/._-])(auth|security|migrations?|crypto|session|thirdparty|saml|webauthn|passcode|credentials?|credential_usage|login|flow_api|flowpilot|rate_limiter)([\/._-]|$)|(^|\/)Dockerfile|(^|\/)(docker-)?compose[^\/]*\.ya?ml$|\.github\/|^factory\/|\.env|secret'
SCOPE_SENSITIVE_LABEL="Sensitive paths (auth flows, passcodes, sessions, crypto, rate limits, migrations, third party, Docker, CI, factory sandbox, secrets)"

PW_TIMEOUT_MS=60000
PW_PROOF_TIMEOUT_MS=90000
