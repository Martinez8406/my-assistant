# My Assistant

My Assistant is a Polish-language personal voice assistant. It keeps notes, tasks, and reminders for a signed-in account, answers in chat or by voice, and can send reminder alerts to a phone through [ntfy](https://ntfy.sh).

The interface and the assistant’s replies are in Polish.

Live app: [https://my-assistant-orpin.vercel.app](https://my-assistant-orpin.vercel.app)

## Features

- Email and password accounts through Supabase Auth: sign up, sign in, password reset, and sign out.
- Text chat and microphone notes. Recorded audio is transcribed on the server, then turned into a memory, task, reminder, or a short reply.
- Spoken replies through ElevenLabs, with a choice of the built-in default voices and a preview. If speech synthesis from the server fails, the browser’s own speech synthesis is used. Voice output can be turned off.
- Memories with categories (person, place, code or PIN, date, general). The user can add, ask about, copy, and delete them.
- Tasks with an optional due date and time. The user can add, list, complete, and delete them.
- Reminders and alarms. The user can create one, move it, or append text. While the app is open, a due reminder shows an in-app alert and can raise a browser notification. A reminder can be snoozed by five minutes.
- Phone alerts. Each account gets its own ntfy topic, shown in the reminders panel, with a test push. When a reminder is due within ntfy’s scheduling window, the server can ask ntfy to deliver it at that time.
- A timed “I’m busy” status.
- A call demo with three scripted incoming-call scenes (a website request, a mechanic, and a clinic). Finishing a scene saves a call log and a follow-up task. This is sample dialogue in the app, not a connection to a telephone network.
- A button that opens a prefilled Google Calendar event for a task or reminder. The app does not call the Google Calendar API.
- Account data in Postgres when `DATABASE_URL` is set, with the browser refreshing that state on focus and about every eight seconds. If the database is unavailable, the browser keeps a copy in `localStorage` under keys scoped to the signed-in user, and sign-out clears those keys.

## Tech stack

- React 19, TypeScript, Vite 6, Tailwind CSS 4
- Express on port 3005 for local development (`npm run dev`)
- Vercel serverless functions in `api/` for the deployed app
- OpenAI for chat (`gpt-4o-mini` by default) and transcription (`gpt-4o-mini-transcribe` by default)
- ElevenLabs text-to-speech (`eleven_v4` by default)
- Supabase Auth and Postgres, with Drizzle ORM
- ntfy for phone notifications

## Architecture

The browser is a single-page app. It loads the public Supabase URL and anon key from `/api/config`, then signs in with the Supabase client. Every other `/api` call sends that session’s access token. The server checks the token with Supabase Auth and uses the returned user id for reads and writes.

OpenAI and ElevenLabs keys stay on the server. The client never receives them.

Locally, `server.ts` serves the Vite app and the API together. On Vercel, the static app is the Vite build and `/api` is handled by the functions in `api/`. Shared data routes (state, memories, tasks, reminders, messages, call logs, settings, phone alerts) go through the catch-all function. Speech, transcription, categorization, and the call demo have their own functions.

Postgres tables (`memories`, `tasks`, `reminders`, `call_logs`, `chat_messages`, `assistant_settings`) store a `user_id`. Persistence queries include that id. The migration also enables row-level security policies that match `auth.uid()` and revokes table access from the Supabase `anon` and `authenticated` roles. The app itself connects with `DATABASE_URL`, so the user-id filter in the API is what separates one account’s rows from another’s.

Phone topics are stored per user in `assistant_settings`. The local server polls due reminders and can show a Windows toast when the assistant tab is closed. `GET` or `POST /api/cron/reminders` can run the same phone dispatch when the request carries `CRON_SECRET`. `vercel.json` does not schedule that route.

## Run locally

Requirements: Node.js.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the env template and fill in the values. The template lists names only.

   ```bash
   cp .env.example .env
   ```

   Required names: `OPENAI_API_KEY`, `ELEVENLABS_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `DATABASE_URL`.

   Optional names: `OPENAI_MODEL`, `OPENAI_TRANSCRIBE_MODEL`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID`, `ELEVENLABS_USE_FETCH`, `NTFY_SERVER`, `NTFY_TOPIC`, `CRON_SECRET`.

   `SUPABASE_URL` is the project URL only, without `/auth/v1` or `/rest/v1`. `SUPABASE_ANON_KEY` is the public anon key. `DATABASE_URL` is the Postgres connection string for that project. Apply `src/db/migrations/0001_add_user_id.sql` to that database (or use the Drizzle scripts in `package.json`: `db:generate`, `db:migrate`, `db:push`, `db:studio`).

3. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3005](http://localhost:3005).

`npm run lint` runs the TypeScript check. `npm run build` writes the client and a bundled server to `dist/`.

`scripts/security-isolation-check.ts` can compare two sessions when `TOKEN_A` and `TOKEN_B` are set. `scripts/backup-legacy-data.ts` and `scripts/claim-legacy-data.ts` are one-time helpers for rows created before accounts existed.

## Author

Built by Marcin Koniuszko with AI-assisted development.
