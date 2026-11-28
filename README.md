<p align="center">
  <img src="app/public/favicon.svg" width="96" alt="SquadFit logo">
</p>

<h1 align="center">SquadFit</h1>

<p align="center"><b>Show up or pay up.</b><br>
A daily fitness race and squad accountability app. Prizes, pledges and vouches are held and paid by Solana programs.</p>

<p align="center">
  <img src="docs/screenshots/landing.png" width="820" alt="SquadFit landing page">
</p>

<p align="center">
  <img src="docs/screenshots/sign-in.png" width="200" alt="Sign in">
  <img src="docs/screenshots/home.png" width="200" alt="Home">
  <img src="docs/screenshots/squad.png" width="200" alt="Squad leaderboard">
  <img src="docs/screenshots/body.png" width="200" alt="Body stats">
</p>

<p align="center">
  <a href="docs/demo/squadfit-demo.webm"><b>Demo video</b></a> &nbsp;·&nbsp;
  <a href="docs/SquadFit-pitch.pdf"><b>Pitch deck</b></a> &nbsp;·&nbsp;
  <a href="docs/dapp-store.md"><b>dApp Store notes</b></a>
</p>

---

## Contents

- [The idea](#the-idea)
- [Proof it runs](#proof-it-runs)
- [How it works](#how-it-works)
- [Sequence diagram](#sequence-diagram)
- [How to use the app](#how-to-use-the-app)
- [Architecture](#architecture)
- [The Solana programs](#the-solana-programs)
- [Sponsor technology](#sponsor-technology)
- [Run it yourself](#run-it-yourself)

## The idea

Most people drop a fitness app within weeks, because nothing happens when they skip a day. Nobody
is watching and nothing is at stake.

SquadFit adds two kinds of pressure:

**1. A race against everyone.** Every day all users get the *same* five exercises. The first five
people in the whole app to finish them score 5, 4, 3, 2 and 1 points. On Saturday the top scorer of
the week claims 20 test USDC from a vault on Solana.

**2. A promise to your friends.** In a squad of up to eight, everyone commits to a weekly step or
workout goal with a pledge. A friend can *vouch* for you by putting a stake behind you. Miss the
goal and your pledge, plus half of their stake, goes to the people who did the work.

### Why put it on a blockchain?

A leaderboard in a normal database can be edited by whoever runs it. Here the **program** assigns the
finish order and points, keeps the list of leaders, holds the prize and pays only the winner. Squad
pledges and vouches sit in a program vault until the week is settled. Anyone can check each step on
Solana Explorer.

### Who it is for

University students and friend groups who already share gym or running plans in a group chat:
roommates chasing 50,000 steps, a first-year learning to train, a club captain keeping members active.

### Features

| Feature | What you get |
| --- | --- |
| Daily five | A new set of five exercises, Sunday to Friday |
| Global ranks | Today, this week and all time, updating live |
| Weekly prize | 20 test USDC, claimed by the winner's own wallet |
| Squads | Invite by code, link or QR; weekly goal, pledges and vouching |
| Step sync | Android Health Connect; manual workout log as fallback |
| Voice coach | An ElevenLabs agent that knows your numbers |
| Plan import | Paste a workout link, get a structured plan (Firecrawl) |
| Body stats | BMI, healthy weight range, water, distance and calories |
| Streaks | Kept on-chain: grows when you hit your squad goal, resets when you miss |
| Badge | A soulbound Token-2022 NFT for a 4-week streak |

## Proof it runs

| | |
| --- | --- |
| Daily race program | [`FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W`](https://explorer.solana.com/address/FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W?cluster=devnet) |
| Test USDC mint | [`HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY`](https://explorer.solana.com/address/HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY?cluster=devnet) |
| 20 USDC locked in the prize vault | [transaction](https://explorer.solana.com/tx/3abJqMN9WtAknAahnZmTiuhfH4jkcpp3acnuBHXfYJH4BRtqif96uq8iby2ZfYkdEjRz8L22UnTzTLpXHa9hoq2d?cluster=devnet) |
| First finisher recorded | [transaction](https://explorer.solana.com/tx/31fpx1P5Cjrj4bfxWKrtYws2Bsy5iBFHM1ZgB2BBUPso5eNXSsYuUA62kK8oRCFKbB5vpPESGthhMVb8SjrXG3yt?cluster=devnet) |
| Race week settled | [transaction](https://explorer.solana.com/tx/5rVcEDVkFN1bMFvpswUFPzRVTaaryXg37DKNbv7f5V1S3wWvAXGYcvsHeW7PRugYG7VnqeLGZPNKCX5Kc2befZQK?cluster=devnet) |
| Race prize claimed | [transaction](https://explorer.solana.com/tx/4Re7LkbqawpSS8jduGVgSbuRBuFSMsQ6bs1mvkosYrLBeZxhKur4VEYGKKEWCPjMeNHRtAatgJ41TmxF2fzr8mTm?cluster=devnet) |

**A squad week, where one member hit the goal and one missed** (2.5 USDC redistributed):

| | |
| --- | --- |
| Squads program | [`4kWn3Gcgsk64VRpFMazwY6HsFaLzhSRhw3hmu3yxX2U2`](https://explorer.solana.com/address/4kWn3Gcgsk64VRpFMazwY6HsFaLzhSRhw3hmu3yxX2U2?cluster=devnet) |
| Pledge locked | [transaction](https://explorer.solana.com/tx/bdDMfFqH8ntR9x53YvV8766yy3nAJhGfeXNiKDYoJzbzfvpVispY7ujzjji2vRwC4iR7Jp2GVi4Rhj4RvENYxSV?cluster=devnet) |
| Vouch placed | [transaction](https://explorer.solana.com/tx/5qLrE5vbuyFe52UPNvaYFzY88rnDt6QRkDjQwZQ1m9jMJXhxgWPfUGCfCreRB2aUr3c9C16CFWANC3aGucHJkXj?cluster=devnet) |
| Squad week settled | [transaction](https://explorer.solana.com/tx/2o7T7E542EfgmfZ6dcp4E5wk8QjoQyLtzQffenoGtWtewBWgeuceGvNBU89AupsuxcKzmxk6GM93NLmFPYdcSJD?cluster=devnet) |
| Winner claimed 5 USDC | [transaction](https://explorer.solana.com/tx/3DFTuvTcPU5AL5g1TqV8WnvdcnrET1WC86DYKZiN4wM6yVeazNGgfGymYptz1stKJN9zWTFQqqkmQqRpvqYqn5Gj?cluster=devnet) |

**The 4-week badge**, minted after a wallet hit its squad goal four weeks running (1-minute weeks):
[mint transaction](https://explorer.solana.com/tx/25ML9cM4oTQY4pmt2hFvmV3mf3jbUoshrAdnxvzBzS6mkhaofyRmrhrLFMWwUpzmJbKqjro1WMKnSoh6befudkYL?cluster=devnet) ·
[token](https://explorer.solana.com/address/FQYTqMtGX1rXrfzZZT77imyjXthXx81pq7Bj9at8k1Qu?cluster=devnet).
It uses Token-2022's non-transferable extension, one per wallet.

## How it works

### The whole app at a glance

```
                           +------------------+
                           |     Sign in      |
                           | email code/demo  |
                           +--------+---------+
                                    |
                           +--------v---------+
                           |  Profile + wallet|
                           +--------+---------+
                                    |
     +-----------+-----------+------+------+-----------+
     |           |           |             |           |
+----v----+ +----v----+ +----v----+  +-----v----+ +----v----+
|  HOME   | |  TODAY  | | SQUADS  |  |  RANKS   | | PROFILE |
| steps   | | the     | | create  |  | today    | | wallet  |
| squads  | | daily   | | join    |  | week     | | details |
| body    | | five    | | pledge  |  | all time | |         |
+----+----+ +----+----+ +----+----+  +-----+----+ +---------+
     |           |           |             |
+----v----+ +----v----+ +----v----+  +-----v----+
|  Coach  | |Exercise | | Settle  |  | Results  |
| + plans | | player  | |  week   |  | + claim  |
+---------+ +---------+ +---------+  +----------+
```

### The week

```
  SUN      MON       TUE       WED       THU       FRI      SAT
+------+ +-------+ +-------+ +-------+ +-------+ +-------+ +----------+
|Cardio| |Calis- | | Jump  | |Cardio | |Calis- | | Mixed | |   REST   |
|      | |thenics| | day   | |       | |thenics| |       | | settle & |
| 5 ex | | 5 ex  | | 5 ex  | | 5 ex  | | 5 ex  | | 5 ex  | |  claim   |
+--+---+ +---+---+ +---+---+ +---+---+ +---+---+ +---+---+ +----+-----+
   |         |         |         |         |         |          |
   +---------+---------+----+----+---------+---------+          |
                            |                                   |
              points add up (max 30 a week) ------------------->+
```

### Finishing a daily milestone

```
  [1]        [2]        [3]        [4]        [5]
  Run   ->   Jog   ->  Jacks ->   Squats ->  Plank
   |          |          |           |          |
   +----------+----------+-----+-----+----------+
                               |
                   one timer at a time, and the
                   server checks the minimum time
                               |
                      +--------v---------+
                      |  All 5 checked?  |--- no ---> keep going
                      +--------+---------+
                               | yes
                      +--------v---------+
                      |  Oracle tells    |
                      |  the program     |
                      +--------+---------+
                               |
                 +-------------v--------------+
                 |  Program assigns position  |
                 |  1st=5  2nd=4  3rd=3       |
                 |  4th=2  5th=1  6th+=0      |
                 +----------------------------+
```

### Where the prize money goes

```
   Week opens                 Saturday                 Winner taps Claim
        |                        |                             |
  +-----v------+          +------v-------+            +--------v--------+
  | 20 test    |          | settle_week  |            |  claim_prize    |
  | USDC moves |          | freezes the  |            | signed by the   |
  | into vault |          | winner list  |            | winner's wallet |
  +-----+------+          +------+-------+            +--------+--------+
        |                        |                             |
   +----v------------------------v---+                         |
   |        PRIZE VAULT (PDA)        |------ 20 USDC --------->+
   |  only the program can spend it  |    (tie: split equally,
   +---------------------------------+     nobody scored: refund)
```

### A squad week

```
        Goal: 50,000 steps         Pledge: 2 USDC each

   Priya 52,000  HIT        Ravi 42,000  MISS
   Arjun 61,000  HIT          ^
   Meera 54,000  HIT          |  Priya vouched 1 USDC on Ravi
                              |
              Ravi's pledge 2.0  +  half of Priya's vouch 0.5
                              |
                        POOL = 2.5 USDC
                        /             \
              80% to those          20% to people who
              who hit goal          vouched for them
```

## Sequence diagram

```mermaid
sequenceDiagram
    actor P as Player
    participant A as App
    participant S as Supabase
    participant C as Solana program
    participant W as Wallet

    P->>A: Connect wallet
    A->>W: Sign link message
    W-->>A: Signature
    A->>S: Verify and save wallet

    loop Five exercises
        P->>A: Start and finish
        A->>S: Check timing
    end

    P->>A: Finish milestone
    A->>S: complete-milestone
    S->>C: complete_milestone (oracle signs)
    C-->>S: Position and points
    S-->>A: Leaderboard updates

    Note over P,C: Rest day
    P->>A: Settle the week
    A->>S: settle
    S->>C: settle_week
    P->>A: Claim prize
    A->>W: Sign claim
    W-->>A: Signed transaction
    A->>C: claim_prize
    C-->>W: 20 test USDC
```

## How to use the app

### 1. Sign in
Enter your email and the 6-digit code. On a demo setup, tap one of the demo accounts instead.

### 2. Connect your wallet
1. Install Phantom or Solflare and switch it to **devnet** (in Phantom: Settings, Developer Settings,
   Testnet Mode).
2. Open **Profile → Wallet** and tap **Connect wallet**.
3. Approve the signature. It is free and moves nothing; the server pays transaction fees.

### 3. Do the daily five
1. Open **Today**.
2. Tap an exercise.
3. **Timed hold or run:** tap **Start timer**, keep the app open, then tap **Done**.
4. **Reps:** tap **Start**, tap **Count one rep** until the target, then **Done**.
5. After all five, tap **Finish milestone**. Your position is written to Solana.

### 4. Check the ranks
**Ranks** has **Today**, **This week** and **All time**. Tap the arrow beside a name to open that
transaction on Solana Explorer.

### 5. Settle and claim
On the rest day open **Weekly results**, tap **Settle the week**, and if you won, **Claim**.

### 6. Squads
1. Connect your wallet first, then **Squads → Create a squad**: name, goal type, target, pledge
   (1 to 10 USDC) and week length.
2. Invite friends from the **Invite** tab (QR, code or link).
3. Tap **Get test USDC** once.
4. In the **Week** tab, tap **Pledge** and approve it in your wallet.
5. In the **Board** tab, pick an amount (up to 5 USDC) and **Vouch** for a friend who has pledged.
6. After the deadline, tap **Settle week**, then **Claim** what the week owes you.

### 7. Badge
After four weekly goals in a row, open **Profile → Wallet** and tap **Mint badge**.

### 8. Coach and plans
Tap **Talk to coach** on Home. To import a plan, choose **Import a plan from a link** and paste the
address of a workout page.

## Architecture

```mermaid
flowchart LR
  U([Player]) --> APP[Expo app: web and Android]
  APP -- signs --> W[Phantom / Solflare]
  APP --> HC[Health Connect]

  subgraph SB[Supabase]
    DB[(Postgres + RLS)]
    FN[Edge functions]
    RT[Realtime]
  end

  subgraph SOL[Solana devnet]
    P[[SquadFit program]]
    V[(Prize vault)]
  end

  APP --> DB
  APP --> FN
  RT --> APP
  FN --> P
  APP -- claim_prize --> P
  P --> V
  FN --> EL[ElevenLabs]
  FN --> FC[Firecrawl]
```

### What is trusted and what is not

```
  TRUSTED (server)                 DECIDED BY THE PROGRAMS
  ------------------------         ----------------------
  "this player finished"           finish order and points
  weekly step totals               weekly leaders
  who may join a squad             custody of every stake
                                   the 80/20 split and payouts
                                   streaks
```

## The Solana programs

Both are written with Anchor, in [`program/`](program/programs).

### Daily race ([`squadfit`](program/programs/squadfit/src/lib.rs))

| Instruction | Who | What |
| --- | --- | --- |
| `start_week` | Week admin | Creates the week and locks the prize in a vault |
| `complete_milestone` | Oracle | Assigns finish rank and points; once per player per day |
| `settle_week` | Anyone, on the rest day | Freezes the winners |
| `claim_prize` | Winner | Moves their share from the vault |
| `reclaim_prize` | Week admin | Refund if nobody scored |

### Squads ([`squads`](program/programs/squads/src/lib.rs))

| Instruction | Who | What |
| --- | --- | --- |
| `create_squad` | Squad authority | Sets the goal and pledge, opens the vault |
| `join_squad` | Member and authority | Adds a member (at most 8) and their streak record |
| `pledge` | Member | Locks the weekly pledge |
| `vouch` | Member | Stakes behind another member; no self or reciprocal vouching |
| `report_progress` | Oracle, after the deadline | Records a member's total |
| `settle_squad_week` | Anyone, after the deadline | Splits the pool and updates streaks |
| `claim_squad` | Member | Takes what the week owes them |

If the oracle never reports, everyone is refunded after three days.

Tests cover the 5-4-3-2-1 order, double completion, tie splitting, early settlement and refunds for
the race; and all-hit, one miss with a voucher, all-miss, the vouching rules, deadlines and the
oracle grace period for squads.

## Sponsor technology

| | Used for | Code |
| --- | --- | --- |
| <img src="app/public/brands/solana.png" width="20"> Solana | Daily race, squad pledges and vouches, vaults, claims | [`program/`](program/programs), [`chain.ts`](supabase/functions/_shared/chain.ts), [`squad`](supabase/functions/squad/index.ts) |
| <img src="app/public/brands/supabase.png" width="20"> Supabase | Auth, Postgres with row level security, edge functions, realtime | [`supabase/`](supabase/migrations) |
| <img src="app/public/brands/elevenlabs.png" width="20"> ElevenLabs | Voice coach agent and spoken reminders | [`coach-tools`](supabase/functions/coach-tools/index.ts) |
| <img src="app/public/brands/firecrawl.png" width="20"> Firecrawl | Import a workout plan from any link | [`import-plan`](supabase/functions/import-plan/index.ts) |
| <img src="app/public/brands/expo.png" width="20"> Expo | Android development build and web | [`app/`](app/app) |

## Run it yourself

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

### Tests

```sh
cd supabase && npm install && npm test        # rules, SQL and row level security
cd app && npm run typecheck
bash program/build.sh test                    # Anchor program, in Linux or WSL
node scripts/chain-demo.mjs                   # a whole prize week on devnet
```

### Release APK

```sh
cd app && npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Sign with your own key; see [docs/dapp-store.md](docs/dapp-store.md). The pitch deck also runs
animated at `/pitch` (arrow keys, `f` for full screen).

### Layout

| Path | Contents |
| --- | --- |
| `app/` | Expo app: screens in `app/app/`, logic in `app/src/` |
| `supabase/` | Migrations, seed, edge functions, tests |
| `program/` | Anchor program and its tests |
| `scripts/` | Devnet setup and demo |
| `landing/`, `web/` | Landing pages and the local server |
| `docs/` | Notes, credits and screenshots |

## Status

- Devnet only. No real money.
- The daily race, prizes, squad pledges, vouches, settlement and streaks are on-chain.
- Runs are checked through Health Connect, planks by a timer, reps are self-reported.
- Voice features need an ElevenLabs account with active access.

## Timeline

Development started on **26 November 2026**, the day before the event: the first off-chain app and
backend. The Solana program, the daily race and the redesign followed during 27–29 November. Commit
dates show when each part was written.

## Licence

[MIT](LICENSE). Photos from Pexels and videos from Mixkit ([credits](docs/media-credits.md)).
Geist Pixel is under the SIL Open Font License. Third-party logos belong to their owners.
