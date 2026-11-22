-- FCM + commitments + habits + notices (idempotent)

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata';

DO $$ BEGIN
  CREATE TYPE device_platform AS ENUM ('android', 'ios');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE commitment_recurrence AS ENUM ('monthly', 'weekly');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE commitment_status AS ENUM ('active', 'paused');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE habit_source AS ENUM ('detected', 'ask', 'user');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE notice_group AS ENUM ('bills', 'cycle', 'system');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL,
  platform device_platform NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS device_tokens_token_uidx ON device_tokens(token);
CREATE INDEX IF NOT EXISTS device_tokens_user_idx ON device_tokens(user_id);

CREATE TABLE IF NOT EXISTS commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title_cipher text NOT NULL,
  detail_cipher text,
  amount double precision NOT NULL,
  icon text NOT NULL DEFAULT 'event',
  category_key text NOT NULL DEFAULT 'bills',
  recurrence commitment_recurrence NOT NULL DEFAULT 'monthly',
  monthly_day integer,
  weekly_dow integer,
  remind_at_local text NOT NULL DEFAULT '09:00',
  status commitment_status NOT NULL DEFAULT 'active',
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  next_fire_at timestamptz,
  last_paid_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commitments_user_idx ON commitments(user_id);
CREATE INDEX IF NOT EXISTS commitments_next_fire_idx ON commitments(next_fire_at)
  WHERE status = 'active' AND next_fire_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label_cipher text NOT NULL,
  typical_amount double precision NOT NULL,
  amount_slop double precision NOT NULL DEFAULT 5,
  category_key text NOT NULL DEFAULT 'other',
  icon text NOT NULL DEFAULT 'notifications',
  dow_mask integer NOT NULL DEFAULT 62,
  local_start text NOT NULL,
  local_end text NOT NULL,
  source habit_source NOT NULL DEFAULT 'detected',
  enabled boolean NOT NULL DEFAULT false,
  suggest_prompt_cipher text,
  fingerprint text NOT NULL,
  next_fire_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS habits_user_fp_uidx ON habits(user_id, fingerprint);
CREATE INDEX IF NOT EXISTS habits_next_fire_idx ON habits(next_fire_at)
  WHERE enabled = true AND next_fire_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "group" notice_group NOT NULL,
  title_cipher text NOT NULL,
  body_cipher text NOT NULL,
  icon text NOT NULL DEFAULT 'notifications',
  unread boolean NOT NULL DEFAULT true,
  commitment_id uuid REFERENCES commitments(id) ON DELETE SET NULL,
  habit_id uuid REFERENCES habits(id) ON DELETE SET NULL,
  deep_link text,
  occurrence_key text NOT NULL,
  pushed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS notices_user_occurrence_uidx ON notices(user_id, occurrence_key);
CREATE INDEX IF NOT EXISTS notices_user_created_idx ON notices(user_id, created_at DESC);
