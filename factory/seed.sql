-- Factory sandbox seed: removes all user data and creates the test users (one per test, because the
-- passcode rate limiter counts per user and lives in the backend's memory). Run by the kit's
-- seed-reset before each browser test; never point it at a real database.
DO $$
BEGIN
  IF current_database() <> 'hanko_factory' THEN
    RAISE EXCEPTION 'factory seed refuses database %', current_database();
  END IF;
END $$;

-- Only user data: the migrations insert reference rows (default tenant, ...) and the backend keeps its
-- signing keys in jwks; emptying every table breaks both. users cascades to emails, passcodes,
-- sessions, credentials and the other per-user tables.
TRUNCATE TABLE users, flows, audit_logs, webhook_events CASCADE;

-- Same shape as upstream e2e/seed/seed.sql.
INSERT INTO users (id, created_at, updated_at) VALUES
  ('11111111-1111-4111-8111-111111111111', current_timestamp, current_timestamp),
  ('22222222-2222-4222-8222-222222222222', current_timestamp, current_timestamp),
  ('33333333-3333-4333-8333-333333333333', current_timestamp, current_timestamp),
  ('44444444-4444-4444-8444-444444444444', current_timestamp, current_timestamp);

INSERT INTO emails (id, user_id, address, verified, created_at, updated_at) VALUES
  ('11111111-aaaa-4aaa-8aaa-111111111111', '11111111-1111-4111-8111-111111111111', 'proof@factory.local', true, current_timestamp, current_timestamp),
  ('22222222-aaaa-4aaa-8aaa-222222222222', '22222222-2222-4222-8222-222222222222', 'retry@factory.local', true, current_timestamp, current_timestamp),
  ('33333333-aaaa-4aaa-8aaa-333333333333', '33333333-3333-4333-8333-333333333333', 'single@factory.local', true, current_timestamp, current_timestamp),
  ('44444444-aaaa-4aaa-8aaa-444444444444', '44444444-4444-4444-8444-444444444444', 'smoke@factory.local', true, current_timestamp, current_timestamp);

INSERT INTO primary_emails (id, email_id, user_id, created_at, updated_at) VALUES
  ('11111111-bbbb-4bbb-8bbb-111111111111', '11111111-aaaa-4aaa-8aaa-111111111111', '11111111-1111-4111-8111-111111111111', current_timestamp, current_timestamp),
  ('22222222-bbbb-4bbb-8bbb-222222222222', '22222222-aaaa-4aaa-8aaa-222222222222', '22222222-2222-4222-8222-222222222222', current_timestamp, current_timestamp),
  ('33333333-bbbb-4bbb-8bbb-333333333333', '33333333-aaaa-4aaa-8aaa-333333333333', '33333333-3333-4333-8333-333333333333', current_timestamp, current_timestamp),
  ('44444444-bbbb-4bbb-8bbb-444444444444', '44444444-aaaa-4aaa-8aaa-444444444444', '44444444-4444-4444-8444-444444444444', current_timestamp, current_timestamp);
