-- Additive multi-user isolation. Existing rows stay unassigned (user_id NULL)
-- except assistant_settings, which uses sentinel __legacy__ so the composite PK works.
-- Do NOT assign legacy rows to a real account here.

ALTER TABLE memories ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE assistant_settings ADD COLUMN IF NOT EXISTS user_id text;

CREATE INDEX IF NOT EXISTS memories_user_id_idx ON memories (user_id);
CREATE INDEX IF NOT EXISTS tasks_user_id_idx ON tasks (user_id);
CREATE INDEX IF NOT EXISTS reminders_user_id_idx ON reminders (user_id);
CREATE INDEX IF NOT EXISTS call_logs_user_id_idx ON call_logs (user_id);
CREATE INDEX IF NOT EXISTS chat_messages_user_id_idx ON chat_messages (user_id);

UPDATE assistant_settings
SET user_id = '__legacy__'
WHERE user_id IS NULL OR user_id = '';

ALTER TABLE assistant_settings ALTER COLUMN user_id SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'assistant_settings_pkey'
  ) THEN
    ALTER TABLE assistant_settings DROP CONSTRAINT assistant_settings_pkey;
  END IF;
END $$;

ALTER TABLE assistant_settings
  ADD CONSTRAINT assistant_settings_pkey PRIMARY KEY (user_id, key);

ALTER TABLE memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS memories_self ON memories;
CREATE POLICY memories_self ON memories
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS tasks_self ON tasks;
CREATE POLICY tasks_self ON tasks
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS reminders_self ON reminders;
CREATE POLICY reminders_self ON reminders
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS call_logs_self ON call_logs;
CREATE POLICY call_logs_self ON call_logs
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS chat_messages_self ON chat_messages;
CREATE POLICY chat_messages_self ON chat_messages
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS assistant_settings_self ON assistant_settings;
CREATE POLICY assistant_settings_self ON assistant_settings
  USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

-- Block direct PostgREST access. The app uses a privileged DATABASE_URL, so
-- every query in persist.ts must also filter by user_id (RLS does not apply
-- to the postgres role unless FORCE RLS + a non-bypass role is used).
DO $$
BEGIN
  BEGIN
    REVOKE ALL ON TABLE memories, tasks, reminders, call_logs, chat_messages, assistant_settings FROM anon;
  EXCEPTION WHEN undefined_object THEN NULL;
  END;
  BEGIN
    REVOKE ALL ON TABLE memories, tasks, reminders, call_logs, chat_messages, assistant_settings FROM authenticated;
  EXCEPTION WHEN undefined_object THEN NULL;
  END;
END $$;
