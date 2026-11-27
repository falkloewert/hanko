# AGENTS.md

## Factory sandbox (glass-factory Level 0 + Level 1)

Local, offline sandbox for agents and CI: `docker-compose.factory.yml` (project name `hanko-factory`, never the folder name). Every credential in it is a dummy.

| Service | What | Host port (loopback) |
| --- | --- | --- |
| `db` | PostgreSQL 12, database `hanko_factory` | none |
| `migrate`, `hanko` | Backend from `backend/` with `factory/hanko-config.yaml` (passcode only, strict passcode rate limit) | `FACTORY_HANKO_PORT` (18000) |
| `elements` | hanko-elements and the frontend SDK from `frontend/` | none |
| `web` | The quickstart app from `quickstart/` | `FACTORY_WEB_PORT` (18888) |
| `mailpit` | SMTP server and mail inspector (`/api/v1`, `DELETE /api/v1/messages`) | `FACTORY_MAIL_PORT` (18025) |
| `seed-reset` | Kit service: `POST /reset` runs `factory/seed.sql` | none |
| `testdb`, `testredis`, `unit` | Go tests without a Docker socket (`factory/unit/test-adapter.patch`, applied in the test image only) | none |

The browser in the sandbox uses `http://web:8080`, `http://hanko:8000` and `http://elements`. Not in the sandbox: real mail, OAuth/SAML providers, webhooks receivers, the internet.

- Start: `docker compose -f docker-compose.factory.yml up -d --build --wait`
- Seed and smoke: `factory/smoke.sh` (login flow up to the passcode mail; a second run inside 5m30s is rate limited on purpose)
- Go tests: `docker compose -f docker-compose.factory.yml exec -T unit go test ./...`
- Evidence run (Go tests, smoke, Playwright proof video, quality gate): `factory/evidence/run-evidence.sh`
- Teardown: `docker compose -f docker-compose.factory.yml down -v`

Seed (`factory/seed.sql`, before every browser test): users `proof@`, `retry@`, `single@`, `smoke@factory.local`, one per test, because the passcode rate limiter (1 per 5m30s, as in #3171) counts per user and lives in the backend's memory. The seed removes user data only; migrations insert reference rows (default tenant) that must stay.
