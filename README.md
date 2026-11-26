# SquadFit

A Seeker-first (Android) fitness tracker. Friends in a squad pledge on a weekly step or
workout goal, can vouch for each other, and a weekly settlement redistributes missed pledges.
A voice coach checks in, and workout plans can be imported from a link.

**Current state:** off-chain only. Money movement goes through a `ChainService` interface backed
by `MockChainService`. No real USDC moves, and there is no Solana program yet.

## Layout

| Path | What is in it |
| --- | --- |
| `app/` | Expo (dev build) app: routes in `app/app/`, logic in `app/src/` |
| `supabase/` | migrations, `seed.sql`, edge functions, tests |
| `program/` | empty until the on-chain phase |
| `docs/` | architecture and demo script |

## Requirements

- Node 22+, **JDK 17**, Android Studio with SDK and an emulator (or an Android phone)
- A hosted Supabase project (Docker is not needed)
- ElevenLabs and Firecrawl API keys, for the coach and plan import

## 1. Backend

Run from the repository root.

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
npx supabase functions deploy --use-api
cp supabase/functions/.env.example supabase/functions/.env   # fill in the keys
npx supabase secrets set --env-file supabase/functions/.env
```

In the dashboard, under Authentication > Email Templates, put `{{ .Token }}` in both the
**Magic Link** and **Confirm signup** templates (see `supabase/templates/otp.html`), so users get
a 6-digit code. Supabase's built-in mailer is heavily rate limited, so sign in before a demo.

### Demo data (optional)

`supabase/seed.sql` creates squad "Hostel B" and four accounts (`priya@squadfit.test` and so on)
**with a password that is public in this repository**. Load it only into a throwaway demo
project: paste it into the SQL editor, then set `EXPO_PUBLIC_DEMO_MODE=1`. Delete those users
afterwards.

## 2. ElevenLabs agent

Create a Conversational AI agent, enable authentication, and add three **client tools** with these
exact names, each with "wait for response" on and no parameters:

| Tool | Description to give the agent |
| --- | --- |
| `get_my_steps_today` | The user's steps and workouts today |
| `get_squad_status` | Each squad member's progress, pledge, vouches and time left |
| `get_next_workout` | The workout or recipe plan the user imported most recently |

Suggested prompt: "You are SquadFit's coach. Be brief and encouraging. Use the tools for any
number; never guess. When guiding a workout, read one set at a time and wait."

## 3. App

```sh
cd app
npm install
cp .env.example .env      # project URL and anon key
npx expo run:android      # development build; Expo Go will not work
```

Expo SDK 58 builds with compileSdk 37 / targetSdk 36; `minSdkVersion` is 26.

### Building on Windows

- **Space in your user folder:** the C++ link step fails (`undefined symbol: std::...`). Point
  `ANDROID_HOME` at a space-free path, for example a junction:
  `New-Item -ItemType Junction -Path C:android-sdk -Target $env:LOCALAPPDATAAndroidSdk`.
- **"Filename longer than 260 characters":** enable Windows long paths, download ninja 1.12 or
  newer, and set `NINJA_PATH` to its `ninja.exe` before `npx expo prebuild` and building.

## Web preview and landing page

```sh
npm run web          # builds the app, then serves both on port 3000
```

`http://localhost:3000` is the landing page (`landing/`), `http://localhost:3000/app` is the app.
After changing app code, run `npm run web:build` and refresh. The browser build is a preview:
Health Connect, background sync and scheduled notifications need Android. The visual style follows
the Sandow fitness UI kit, recreated in code without its artwork.

## Tests

```sh
cd supabase && npm install && npm test   # settlement, activity rules, plan clean-up, SQL and RLS
cd app && npm run typecheck
```

The SQL tests run the migrations and seed in an in-process Postgres (PGlite) with a stand-in for
Supabase's `auth` schema. They need no Docker, and they do not replace a check against the real
project. On Windows, run tests from a path with an uppercase drive letter (`D:\...`).

## Settlement rules

Implemented in `supabase/functions/_shared/settlement.ts`:

- Goal hit: pledge returned plus a share of the pool.
- Goal missed: pledge goes to the pool; each voucher of that member loses half their stake to it.
- Pool: 80% split equally among members who hit; 20% to vouchers of those members, by stake.
- Nobody hit: everything is refunded.
- No self-vouching, no reciprocal vouching in a week, no vouching after the deadline.

Where the rules were silent: only members who pledged are settled; a member must pledge before
anyone can vouch for them; if no winner had a voucher, winners get the whole pool; rounding dust
is distributed so that money in equals money out to the micro-USDC.

## Known limits

- **Not cheat-proof.** The server rejects days over 40,000 steps and typed-in steps through
  `sync-activity`, but it trusts the phone, and a signed-in user can write their own activity rows
  directly (within the cap).
- Progress is counted by calendar day, so a 2-minute demo week counts the whole of today.
- Android decides when background sync runs.
- A reminder notification does not speak by itself: tapping it plays the audio.

## Licence

MIT, see [LICENSE](LICENSE).
