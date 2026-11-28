<img src="app/public/favicon.svg" width="64" alt="">

# SquadFit

**Show up or pay up.** Five exercises a day. The first five finishers score, and the week's top
scorer claims a prize from a Solana vault. Squads add weekly step goals, pledges and vouching.

Built for the Dev3pack Global Hackathon 2026. Runs on **Solana devnet** with test USDC.

## Proof it runs

| | |
| --- | --- |
| Program | [`FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W`](https://explorer.solana.com/address/FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W?cluster=devnet) |
| Test USDC mint | [`HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY`](https://explorer.solana.com/address/HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY?cluster=devnet) |
| 20 USDC locked in the prize vault | [transaction](https://explorer.solana.com/tx/3abJqMN9WtAknAahnZmTiuhfH4jkcpp3acnuBHXfYJH4BRtqif96uq8iby2ZfYkdEjRz8L22UnTzTLpXHa9hoq2d?cluster=devnet) |
| First finisher recorded | [transaction](https://explorer.solana.com/tx/31fpx1P5Cjrj4bfxWKrtYws2Bsy5iBFHM1ZgB2BBUPso5eNXSsYuUA62kK8oRCFKbB5vpPESGthhMVb8SjrXG3yt?cluster=devnet) |
| Week settled | [transaction](https://explorer.solana.com/tx/5rVcEDVkFN1bMFvpswUFPzRVTaaryXg37DKNbv7f5V1S3wWvAXGYcvsHeW7PRugYG7VnqeLGZPNKCX5Kc2befZQK?cluster=devnet) |
| Prize claimed | [transaction](https://explorer.solana.com/tx/4Re7LkbqawpSS8jduGVgSbuRBuFSMsQ6bs1mvkosYrLBeZxhKur4VEYGKKEWCPjMeNHRtAatgJ41TmxF2fzr8mTm?cluster=devnet) |

## How the daily race works

1. Sunday to Friday, everyone gets the same five exercises (Indian time).
2. The first five people to finish score 5, 4, 3, 2 and 1 points.
3. On Saturday anyone can settle the week.
4. The top score claims 20 test USDC. A tie splits it.

A server key tells the program that a player finished. **Finish order, points, winners and payout are
decided by the program**, which keeps the list of leaders as results arrive.

## Architecture

```mermaid
flowchart LR
  U([Player]) --> APP[Expo app: web and Android]
  APP -- signs --> W[Phantom / Solflare]

  subgraph SB[Supabase]
    DB[(Postgres + RLS)]
    FN[Edge functions]
  end

  subgraph SOL[Solana devnet]
    P[[SquadFit program]]
    V[(Prize vault)]
  end

  APP --> DB
  APP --> FN
  FN -- oracle: complete_milestone --> P
  FN -- start_week / settle_week --> P
  APP -- claim_prize --> P
  P --> V
  FN --> EL[ElevenLabs]
  FN --> FC[Firecrawl]
  APP --> HC[Health Connect]
```

## Sponsor technology

| | Used for | Code |
| --- | --- | --- |
| Solana | Daily race, prize vault, claims (Anchor) | [`program/`](program/programs/squadfit/src/lib.rs), [`_shared/chain.ts`](supabase/functions/_shared/chain.ts) |
| Supabase | Auth, Postgres with row level security, edge functions, realtime | [`supabase/`](supabase/migrations) |
| ElevenLabs | Voice coach agent and spoken reminders | [`coach-tools`](supabase/functions/coach-tools/index.ts) |
| Firecrawl | Import a workout plan from any link | [`import-plan`](supabase/functions/import-plan/index.ts) |
| Expo | Android development build and web | [`app/`](app/app) |

## Program

| Instruction | Who | What |
| --- | --- | --- |
| `start_week` | Week admin | Creates the week and locks the prize in a vault |
| `complete_milestone` | Oracle | Assigns finish rank and points; once per player per day |
| `settle_week` | Anyone, on the rest day | Freezes the winners |
| `claim_prize` | Winner | Moves their share from the vault |
| `reclaim_prize` | Week admin | Refund if nobody scored |

## Squads

A squad sets a weekly step or workout goal. Members pledge and may vouch for each other. A missed
goal sends the pledge, and half of each vouch on that member, to a pool: 80% to those who hit the
goal, 20% to their vouchers. No self-vouching or reciprocal vouching. Rules and rounding:
[`settlement.ts`](supabase/functions/_shared/settlement.ts).

## Run it

Needs Node 22+, a Supabase project, and for Android JDK 17 with the Android SDK.

```sh
# Backend (hosted Supabase, no Docker)
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase functions deploy --use-api
cp supabase/functions/.env.example supabase/functions/.env   # fill in, then:
npx supabase secrets set --env-file supabase/functions/.env

# App
cd app && npm install
cp .env.example .env          # project URL and publishable key
npx expo start                # web: press w
npx expo run:android          # development build, not Expo Go

# Landing page at :3000 and app at :3000/app
cd .. && npm run web
```

The server also needs `ORACLE_SECRET_KEY`, `TREASURY_SECRET_KEY` and `TEST_USDC_MINT` as secrets;
see [`scripts/`](scripts). In Supabase, put `{{ .Token }}` in the Magic Link email template.

`supabase/seed.sql` creates demo accounts **with a password that is public here**. Load it only into
a throwaway project.

On Windows: a space in your user folder breaks the C++ link step (point `ANDROID_HOME` at a
space-free junction), and paths over 260 characters need ninja 1.12+ via `NINJA_PATH`.

## Tests

```sh
cd supabase && npm install && npm test        # rules, SQL and row level security
cd app && npm run typecheck
bash program/build.sh test                    # Anchor program, in Linux or WSL
node scripts/chain-demo.mjs                   # a whole prize week on devnet
```

## Layout

| Path | Contents |
| --- | --- |
| `app/` | Expo app: screens in `app/app/`, logic in `app/src/` |
| `supabase/` | Migrations, seed, edge functions, tests |
| `program/` | Anchor program and its tests |
| `scripts/` | Devnet setup and demo |
| `landing/`, `web/` | Landing pages and the local server |

## Status

- Devnet only. No real money.
- The daily race and prize are on-chain. Squad pledges are recorded off-chain.
- Runs are checked through Health Connect, planks by a timer, reps are self-reported.
- Demo weeks shorten every target so a week fits on stage.

## Timeline

Development started on **26 November 2026**, the day before the event: the first off-chain app and
backend. The Solana program, the daily race and the redesign followed during 27–29 November. Commit
dates show when each part was written.

## Licence

[MIT](LICENSE). Photos from Pexels and videos from Mixkit ([credits](docs/media-credits.md)).
Geist Pixel is under the SIL Open Font License. Third-party logos belong to their owners.
