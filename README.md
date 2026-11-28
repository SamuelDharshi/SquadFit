<p align="center">
  <img src="app/public/favicon.svg" width="110" alt="SquadFit logo">
</p>

<h1 align="center">SquadFit</h1>

<p align="center"><b>Show up or pay up.</b><br>
A team fitness challenge: friends put up 2 USDC, race a daily workout with camera-counted reps,<br>
and a Solana program pays the winners.</p>

<p align="center">
  <a href="https://squadfit.luffyy.tech"><b>squadfit.luffyy.tech</b></a> &nbsp;·&nbsp;
  <a href="https://squadfit-ten.vercel.app"><b>mirror</b></a> &nbsp;·&nbsp;
  <a href="https://squadfit-ten.vercel.app/app"><b>open the app</b></a> &nbsp;·&nbsp;
  <a href="https://squadfit-ten.vercel.app/pitch"><b>pitch deck</b></a> &nbsp;·&nbsp;
  <a href="docs/demo/squadfit-demo.webm"><b>demo video</b></a> &nbsp;·&nbsp;
  <a href="https://publish.solanamobile.com/dapp/xyz.squadfit.app"><b>dApp Store listing</b></a> &nbsp;·&nbsp;
  <a href="FEEDBACK.md"><b>sponsor feedback</b></a>
</p>

<p align="center">
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white">
  <img alt="React Native" src="https://img.shields.io/badge/React%20Native-0.88-20232a?logo=react">
  <img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet-14f195?logo=solana&logoColor=black">
  <img alt="Anchor 1.2" src="https://img.shields.io/badge/Anchor-1.2-512da8">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20Functions-3ecf8e?logo=supabase&logoColor=white">
  <img alt="ElevenLabs" src="https://img.shields.io/badge/ElevenLabs-voice%20coach-111111">
</p>

<p align="center">
  <a href="#solana"><img src="app/public/brands/solana.png" width="46" height="46" alt="Solana"></a>&nbsp;&nbsp;&nbsp;
  <a href="#firecrawl"><img src="app/public/brands/firecrawl.png" width="46" height="46" alt="Firecrawl"></a>&nbsp;&nbsp;&nbsp;
  <a href="#supabase"><img src="app/public/brands/supabase.png" width="46" height="46" alt="Supabase"></a>&nbsp;&nbsp;&nbsp;
  <a href="#elevenlabs"><img src="app/public/brands/elevenlabs.png" width="46" height="46" alt="ElevenLabs"></a>&nbsp;&nbsp;&nbsp;
  <a href="#expo"><img src="app/public/brands/expo.png" width="46" height="46" alt="Expo"></a>
</p>

<p align="center">
  <img src="docs/screenshots/landing.png" width="840" alt="SquadFit landing page">
</p>

<p align="center">
  <img src="docs/screenshots/team.png" width="200" alt="Team: pot and what the winner gets">
  <img src="docs/screenshots/today.png" width="200" alt="Today">
  <img src="docs/screenshots/ranks.png" width="200" alt="Global team scoreboard">
  <img src="docs/screenshots/results.png" width="200" alt="Results and prizes">
</p>

> **Devnet only.** The USDC is a test token handed out by a faucet inside the app. It has no value
> and no real money moves.

---

## Contents

1. [The idea](#the-idea)
2. [The rules](#the-rules)
3. [How it works, in pictures](#how-it-works-in-pictures)
4. [Sequence diagrams](#sequence-diagrams)
5. [How to use the app](#how-to-use-the-app)
6. [The whole app, screen by screen](#the-whole-app-screen-by-screen)
7. [Sponsor technology](#sponsor-technology): [Solana](#solana) · [Solana Mobile](#solana-mobile) · [Firecrawl](#firecrawl) · [Supabase](#supabase) · [ElevenLabs](#elevenlabs) · [Expo](#expo)
8. [Built with Expo](#built-with-expo)
9. [Counting reps with the camera](#counting-reps-with-the-camera)
10. [The voice coach (ElevenLabs)](#the-voice-coach-elevenlabs)
11. [Supabase and the SQL](#supabase-and-the-sql)
12. [Architecture](#architecture)
13. [The Solana program](#the-solana-program)
14. [Proof on devnet](#proof-on-devnet)
15. [Solana dApp Store](#solana-dapp-store)
16. [Run it yourself](#run-it-yourself)
17. [What works and what does not](#what-works-and-what-does-not)
18. [Every resource we used](#every-resource-we-used)
19. [Sponsor feedback](#sponsor-feedback)

## The idea

Every friend group has said "we'll all get fit". It lasts about a week. Fitness apps count your
steps, but nobody notices when you stop, and stopping costs nothing.

SquadFit gives you two reasons to show up:

- **Your team is watching.** Five to eight friends do the same five exercises every day, and the
  order you finish in is public.
- **There is a pot.** Everyone puts in 2 USDC. The best of your team takes it with a bonus, and the
  best team of all wins for every member.

**Why a blockchain?** A leaderboard in an ordinary database can be edited by whoever runs it. Here a
Solana program holds the deposits, decides who finished in which order, keeps the points and pays
the winners. Anyone can check each step on Solana Explorer.

**Who it is for:** students and friend groups who already share gym plans in a group chat.

## The rules

| | |
| --- | --- |
| Team | 5 to 8 members, unique name |
| Deposit | 2 USDC each, before the week starts (Sunday 00:00 IST) |
| Race | Sunday to Friday, five exercises a day. Saturday is rest and results |
| Daily points | First five in your team to finish: **5, 4, 3, 2, 1**. Others: 0 |
| Streak | Finish all six days: **+2** |
| Comeback | Last week's lowest scorer: **+1** on their first finish |
| Team prize | Top scorer takes the pot **+ 20 USDC**. Ties split |
| Global prize | Best team by average points per depositing member: **50 USDC for each** |
| Too few | Under 5 deposits: the team sits out and is refunded |
| Seasons | 4 weeks. Most weekly wins: **100 USDC each** and a non-transferable badge |
| Claims | Never expire |

A team of 5 means a pot of 10, so the winner receives **30 USDC**; 6 members, **32**; 8, **36**.

## How it works, in pictures

### The week

```
   before        SUN      MON      TUE      WED      THU      FRI        SAT
 +---------+  +------+ +------+ +------+ +------+ +------+ +------+  +-----------+
 | form a  |  |Cardio| |Calis-| | Jump | |Cardio| |Calis-| |Mixed |  | rest      |
 | team    |->|      | |then- | | day  | |      | |then- | |      |->| settle    |
 | deposit |  | five | | ics  | | five | | five | | ics  | | five |  | claim     |
 +---------+  +------+ +------+ +------+ +------+ +------+ +------+  | deposit   |
      ^                                                              | next week |
      |                                                              +-----+-----+
      +--------------------- the next week opens by itself ----------------+
```

### One day, from your side

```
   +--------+    +--------+    +--------+    +--------+    +--------+
   | 1 run  |--->| 2 jog  |--->|3 jacks |--->|4 squats|--->|5 plank |
   | Health |    | Health |    | camera |    | camera |    | timer  |
   | Connect|    | Connect|    | counts |    | counts |    |        |
   +--------+    +--------+    +--------+    +--------+    +---+----+
                                                               |
                                              all five accepted by the database?
                                                               |  yes
                                                               v
                                                  +------------------------+
                                                  | "Finish milestone"     |
                                                  | program gives you your |
                                                  | place: 5 4 3 2 1 or 0  |
                                                  +------------------------+
```

### Where the money goes

```
   you          you          you          you          you
  2 USDC       2 USDC       2 USDC       2 USDC       2 USDC
     \            \            |            /            /
      +------------+-----------+-----------+------------+
                               v
                  +--------------------------+        +------------------------+
                  |  TEAM VAULT (this week)  |<-------|   PRIZE TREASURY       |
                  |        10 USDC           |  +20   |   pays bonus, global   |
                  +------------+-------------+        |   and season prizes    |
                               |                      +-----------+------------+
                  Saturday     v                                  |
                  +--------------------------+        best team   v
                  |  top scorer claims 30    |        +------------------------+
                  +--------------------------+        | 50 USDC to each member |
                                                      +------------------------+
```

### The loop that brings you back

```
        +------------+      +------------+      +------------+      +------------+
        |  WEEK 1    |      |  WEEK 2    |      |  WEEK 3    |      |  WEEK 4    |
        |  base      |----->|  +10%      |----->|  +20%      |----->| challenge  |
        |  15 push   |      |  17 push   |      |  18 push   |      | 20 push    |
        |  20 squats |      |  22 squats |      |  24 squats |      | 26 squats  |
        +------------+      +------------+      +------------+      +-----+------+
                                                                          |
                     +----------------------------------------------------+
                     v
          +----------------------+
          | SEASON CHAMPION      |  100 USDC each + badge
          | most weekly wins     |  then season 2 begins
          +----------------------+
```

### The app's screens

```
                              +------------------+
                              |     Sign in      |
                              +--------+---------+
                                       |
        +-----------+-----------+------+------+------------+
        |           |           |             |            |
   +----v----+ +----v----+ +----v----+  +-----v----+  +----v----+
   |  HOME   | |  TODAY  | |  TEAM   |  |  RANKS   |  | PROFILE |
   | steps   | | five    | | create  |  | week     |  | wallet  |
   | points  | | points  | | join    |  | all time |  | details |
   | body    | | left    | | deposit |  | explorer |  |         |
   +----+----+ +----+----+ +----+----+  +-----+----+  +---------+
        |           |           |             |
   +----v----+ +----v----+ +----v----+  +-----v----+
   |  Coach  | |Exercise | | Invite  |  | Results  |
   | + plans | | player  | | by QR   |  | + claim  |
   +---------+ +---------+ +---------+  +----------+
```

## Sequence diagrams

### Depositing

```mermaid
sequenceDiagram
    actor M as Member
    participant A as App
    participant F as Supabase function
    participant W as Wallet
    participant P as Teams program

    M->>A: Deposit 2 USDC
    A->>F: prepare_deposit
    F-->>A: Transaction (server pays the fee)
    A->>W: Please sign
    W-->>A: Signed
    A->>P: deposit_stake
    P-->>P: USDC into the team vault
    A->>F: confirm_deposit
    F-->>A: Pot updates for everyone
```

### A day, then Saturday

```mermaid
sequenceDiagram
    actor M as Member
    participant A as App
    participant S as Supabase
    participant P as Teams program

    loop five exercises
        M->>A: do the exercise
        A->>S: check timer, camera count or run
    end
    M->>A: Finish milestone
    A->>S: complete-milestone
    S->>P: complete_milestone (oracle signs)
    P-->>S: place and points

    Note over M,P: Saturday
    M->>A: Settle
    A->>S: settle_global
    S->>P: settle_team_week, settle_global_week
    M->>A: Claim
    A->>P: claim_team / claim_grand (member signs)
    P-->>M: test USDC
```

## How to use the app

### 1. Open it
Go to [squadfit.luffyy.tech](https://squadfit.luffyy.tech) (or the
[mirror](https://squadfit-ten.vercel.app)) and tap **Open app**.

- **Just looking?** Tap **Sign in as Aanya** (a test member of the team *Night Owls*).
- **Playing properly?** Enter your email and the 6-digit code.

### 2. Connect a wallet
1. Install [Phantom](https://phantom.com) or [Solflare](https://solflare.com).
2. Switch it to **devnet** (Phantom: Settings → Developer Settings → Testnet Mode).
3. In the app: **Profile → Wallet → Connect wallet**, and approve the signature. It is free.

You do not need any SOL: the server pays transaction fees.

### 3. Get a team
**Team** tab → create one with a unique name, or type a team name or code and **Join**. Invite
friends from **Members** (QR, code or link). Teams change only between weeks.

### 4. Deposit
1. **Get test USDC** (the built-in faucet gives you 2).
2. **Deposit 2 USDC for week N** and approve it in your wallet.

Deposits close when the week starts. A team needs five deposits to race.

### 5. Race
Open **Today** and tap an exercise.

| Exercise | What you do |
| --- | --- |
| Reps | **Start camera**, put the phone where it sees your whole body, do the reps, **Done** |
| Plank | **Start timer** and keep the app open to the end |
| Run or jog | Record it with any Health Connect app, then **Check Health Connect** (Android) |
| Skips, skater hops | Count them yourself, at least 2 seconds each |

After all five, tap **Finish milestone**. Your place is written to Solana.

### 6. Saturday
Open **Results and prizes** → **Settle my team**, then **Settle all teams**, then **Claim**. Remember
to deposit for the next week.

### 7. Season
After four weeks the champion team's members can claim and **Mint champion badge**.

## The whole app, screen by screen

```
 sign in --> profile --> wallet --> team --> deposit --> today --> exercise --> finish
                                                                                  |
          next week <-- deposit <-- claim <-- results <-- Saturday <-- ranks <----+
```

| Screen | | What happens there |
| --- | :-: | --- |
| **Sign in** | <img src="docs/screenshots/sign-in.png" width="150" alt="Sign in"> | Email and a 6-digit code. Test members are one tap on the web |
| **Home** | <img src="docs/screenshots/home.png" width="150" alt="Home"> | Steps, points, your team, body numbers and the coach |
| **Team** | <img src="docs/screenshots/team.png" width="150" alt="Team"> | The pot, what the winner gets, the deposit button, members and invite QR |
| **Today** | <img src="docs/screenshots/today.png" width="150" alt="Today"> | Five exercises, teammates done, points still open |
| **Ranks** | <img src="docs/screenshots/ranks.png" width="150" alt="Ranks"> | Teams by average this week and all time, with Explorer links |
| **Results** | <img src="docs/screenshots/results.png" width="150" alt="Results"> | Winners, settle and claim buttons, season state, share image |

## Sponsor technology

| | Sponsor | What it does in SquadFit | If you removed it |
| :-: | --- | --- | --- |
| <img src="app/public/brands/solana.png" width="28" height="28" alt=""> | [Solana](#solana) | Holds deposits, ranks finishers, picks winners, pays prizes, opens new weeks | No pot, and anyone running the server could edit the leaderboard |
| <img src="landing/brand/phantom.png" width="28" height="28" alt=""> <img src="landing/brand/solflare.png" width="28" height="28" alt=""> | [Solana Mobile](#solana-mobile) | Signs deposits and claims on a phone through Mobile Wallet Adapter | No way to sign on Android |
| <img src="app/public/brands/firecrawl.png" width="28" height="28" alt=""> | [Firecrawl](#firecrawl) | Turns any workout or recipe web page into a structured plan | You would retype plans by hand |
| <img src="app/public/brands/supabase.png" width="28" height="28" alt=""> | [Supabase](#supabase) | Accounts, database, rules, edge functions, live updates | No app backend |
| <img src="app/public/brands/elevenlabs.png" width="28" height="28" alt=""> | [ElevenLabs](#elevenlabs) | A voice coach that talks, with real numbers | A silent app |
| <img src="app/public/brands/expo.png" width="28" height="28" alt=""> | [Expo](#expo) | One codebase for Android and the web | Two apps to write |

### Solana

<img src="app/public/brands/solana.png" width="56" height="56" alt="">

The money and the scoring live in one Anchor program. The server may only say "this member did the
five". Everything that follows from it is decided on-chain.

```
   server (oracle)                        teams program
   ---------------                        -------------
   "Aanya finished day 3"  ----------->   which day is it by the chain clock?
                                          has she deposited? are there 5 deposits?
                                          already finished today?
                                          count the finishers  ->  place
                                          place -> 5 4 3 2 1 0 points
                                          six days done?        +2
                                          came last last week?  +1
```

**Scoring, decided by the program** ([`program/programs/teams/src/lib.rs`](https://github.com/SamuelDharshi/SquadFit/blob/main/program/programs/teams/src/lib.rs#L184-L226))

```rust
pub fn complete_milestone(ctx: Context<CompleteMilestone>, day: u8) -> Result<()> {
    let week = &ctx.accounts.week;
    let now = Clock::get()?.unix_timestamp;
    require!(now >= week.start_ts, TeamError::WeekNotStarted);
    let today = (now - week.start_ts) / week.day_seconds;
    require!(today < DAYS, TeamError::RestDay);
    require!(i64::from(day) == today, TeamError::WrongDay);

    let member = ctx.accounts.member.key();
    let team_week_key = ctx.accounts.team_week.key();
    let team_week = &mut ctx.accounts.team_week;
    require!(!team_week.settled, TeamError::AlreadySettled);
    require!(team_week.count >= MIN_MEMBERS, TeamError::TeamTooSmall);
    let index = roster_index(team_week, &member)?;
    let bit = 1u8 << day;
    require!(team_week.done[index] & bit == 0, TeamError::AlreadyFinished);

    let first_finish = team_week.done[index] == 0;
    team_week.done[index] |= bit;
    team_week.finishers[day as usize] += 1;
    let rank = team_week.finishers[day as usize];
    let points = if rank <= 5 { 6 - rank } else { 0 };
    team_week.day_points[index][day as usize] = points;

    let mut bonus = 0;
    if team_week.done[index] == (1 << DAYS) - 1 {
        bonus += STREAK_POINTS;
    }
    if first_finish {
        if let Some(previous) = &ctx.accounts.previous {
            require!(
                previous.team == team_week.team && previous.week + 1 == week.number,
                TeamError::WrongPreviousWeek
            );
            if came_last(previous, &member) {
                bonus += COMEBACK_POINTS;
            }
        }
    }
    team_week.totals[index] += points + bonus;
    emit!(MilestoneFinished { team_week: team_week_key, member, day, rank, points, bonus });
    Ok(())
}
```

**Who gets the comeback point** ([`program/programs/teams/src/lib.rs`](https://github.com/SamuelDharshi/SquadFit/blob/main/program/programs/teams/src/lib.rs#L484-L490))

```rust
fn came_last(previous: &TeamWeek, wallet: &Pubkey) -> bool {
    let totals = &previous.totals[..previous.count as usize];
    let (Some(low), Some(high)) = (totals.iter().min(), totals.iter().max()) else {
        return false;
    };
    low < high && roster_index(previous, wallet).is_ok_and(|i| totals[i] == *low)
}
```

Accounts:

```
  Config ["config"]                    admin, oracle, USDC mint
  Treasury ["treasury"]                pays bonuses, global and season prizes
  Week ["week", n]                     start time, best average, top teams
  Season ["season", first week]        four weeks of wins and points
  Team ["team", name]                  members, locked while racing
  TeamWeek ["team_week", team, n]      who deposited, finish counters, points, claims
  Vault ["week_vault", team week]      that team's deposits for that week
```

### Solana Mobile

<img src="landing/brand/phantom.png" width="28" height="28" alt=""> <img src="landing/brand/solflare.png" width="28" height="28" alt="">

On Android the wallet is a separate app. Mobile Wallet Adapter opens it, asks, and returns. The same
functions are implemented for the browser in `wallet.web.ts`.

**Connecting and proving ownership** ([`app/src/lib/wallet.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/app/src/lib/wallet.ts#L14-L26))

```ts
export async function connectAndSign(
  message: string,
): Promise<{ address: string; signature: Uint8Array }> {
  return transact(async (wallet) => {
    const { accounts } = await wallet.authorize({ identity: IDENTITY, chain: 'solana:devnet' });
    const [signed] = await wallet.signMessages({
      addresses: [accounts[0].address],
      payloads: [new TextEncoder().encode(message)],
    });
    // The wallet returns the message with the 64-byte signature appended.
    return { address: toPublicKey(accounts[0].address).toBase58(), signature: signed.slice(-64) };
  });
}
```

### Firecrawl

<img src="app/public/brands/firecrawl.png" width="56" height="56" alt="">

People save workout plans from blogs and then never follow them. In SquadFit you paste the link, and
the plan comes back as data the app can list and the coach can talk you through.

```
  you paste a link            Supabase edge function               Firecrawl
  +---------------+          +----------------------+          +------------------+
  | Import a plan | -------> | import-plan          | -------> | POST /v2/scrape  |
  | https://...   |          | 1 is it a public URL?|          | JSON schema +    |
  +---------------+          | 2 keep the key secret|          | prompt           |
                             +----------+-----------+          +--------+---------+
                                        |                               |
                                        |  <----- structured JSON ------+
                                        v
                             +----------------------+
                             | normalisePlan()      |  the page is untrusted:
                             | keep known fields    |  only expected fields,
                             | save to workout_plans|  with length limits
                             +----------+-----------+
                                        v
                         exercises: name, sets, reps, rest, notes
                         or a recipe: ingredients and steps
```

**How to use it:** Home → **Talk to coach** → **Import a plan from a link** → paste → **Import**.

**The Firecrawl call** ([`supabase/functions/import-plan/index.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/import-plan/index.ts#L8-L20))

```ts
const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${env('FIRECRAWL_API_KEY')}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    url,
    formats: [{ type: 'json', schema: PLAN_SCHEMA, prompt: PLAN_PROMPT }],
    onlyMainContent: true,
  }),
  signal: AbortSignal.timeout(90_000),
});
```

**The shape we ask Firecrawl for** ([`supabase/functions/_shared/plan.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/_shared/plan.ts#L3-L26))

```ts
export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['workout', 'recipe'] },
    title: { type: 'string' },
    exercises: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          sets: { type: 'number' },
          reps: { type: 'string' },
          rest_seconds: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['name'],
      },
    },
    ingredients: { type: 'array', items: { type: 'string' } },
    steps: { type: 'array', items: { type: 'string' } },
  },
  required: ['kind', 'title'],
};
```

**The instruction** ([`supabase/functions/_shared/plan.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/_shared/plan.ts#L28-L29))

```ts
export const PLAN_PROMPT =
  'Extract the workout plan on this page. If it is a recipe instead, set kind to "recipe" and fill ingredients and steps. Do not invent anything that is not on the page.';
```

### Supabase

<img src="app/public/brands/supabase.png" width="56" height="56" alt="">

Supabase is the whole backend: email-code sign-in, Postgres with row level security, SQL functions
that enforce the rules, Edge Functions that talk to Solana, ElevenLabs and Firecrawl, and Realtime
so screens move when a teammate finishes. Tables, functions and queries are listed in full under
[Supabase and the SQL](#supabase-and-the-sql).

**Live screens with Realtime** ([`app/src/lib/team.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/app/src/lib/team.ts#L438-L448))

```ts
export function useSeasonRealtime(onChange: () => void) {
  useEffect(() => {
    const channel = supabase
      .channel(`season:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'season_pings' }, onChange)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [onChange]);
}
```

### ElevenLabs

<img src="app/public/brands/elevenlabs.png" width="56" height="56" alt="">

```
  talk:   app --token--> ElevenLabs agent --asks--> app tool --> Supabase --> real number
  read:   app --> coach-tools --> text-to-speech --> mp3 --> speaker
                                   (no audio? the device voice reads the same words)
```

**Tools the agent can call** ([`app/src/lib/coach-tools.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/app/src/lib/coach-tools.ts#L9-L13))

```ts
export const coachClientTools = {
  get_my_steps_today: async () => JSON.stringify(await coachTool('get_my_steps_today')),
  get_squad_status: async () => JSON.stringify(await coachTool('get_squad_status')),
  get_next_workout: async () => JSON.stringify(await coachTool('get_next_workout')),
};
```

**Text-to-speech, with a fallback** ([`supabase/functions/coach-tools/index.ts`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/coach-tools/index.ts#L111-L127))

```ts
async function speak(message: string) {
  const voice = Deno.env.get('ELEVENLABS_VOICE_ID') || 'JBFqnCBsd6RMkjVDRZzb';
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, model_id: 'eleven_flash_v2_5' }),
    },
  );
  // No audio from ElevenLabs: send the words, and the device reads them out.
  if (!res.ok) {
    console.error('elevenlabs', res.status);
    return { text: message, audio_base64: null };
  }
  return { text: message, audio_base64: encodeBase64(new Uint8Array(await res.arrayBuffer())) };
}
```

### Expo

<img src="app/public/brands/expo.png" width="56" height="56" alt="">

The same screens run on Android and on the web. Where the platforms differ, a `.web.tsx` file sits
beside the native one: wallet, coach, rep camera and result sharing.

**The rep-counting camera on Android** ([`app/src/components/PoseCamera.tsx`](https://github.com/SamuelDharshi/SquadFit/blob/main/app/src/components/PoseCamera.tsx#L24-L37))

```tsx
<WebView
  // A secure origin, so the page may open the camera.
  source={{ html: POSE_PAGE, baseUrl: 'https://localhost' }}
  originWhitelist={['*']}
  javaScriptEnabled
  mediaPlaybackRequiresUserAction={false}
  allowsInlineMediaPlayback
  mediaCapturePermissionGrantType="grant"
  scrollEnabled={false}
  onMessage={(event) => {
    const message = parsePoseMessage(event.nativeEvent.data);
    if (message) onMessage(message);
  }}
/>
```

## Built with Expo

SquadFit is one [Expo](https://expo.dev) (SDK 58, React Native 0.88) codebase for Android and web.

| Expo piece | Used for |
| --- | --- |
| `expo-router` | File-based screens in [`app/app/`](app/app) |
| Development build (`expo-dev-client`) | Native modules that Expo Go does not include |
| `expo-camera` | Camera permission and QR scanning |
| `expo-notifications` | Coach check-in and the Saturday deposit reminder |
| `expo-audio`, `expo-file-system` | Playing the coach's speech |
| `expo-speech` | The device voice when ElevenLabs sends no audio |
| `expo-sharing` | Sharing the result card |
| `expo-background-task` | Background step sync |
| Web export | The same app at `/app` on Vercel |
| Config plugin | [`with-ninja-path.js`](app/plugins/with-ninja-path.js), a Windows long-path build fix |

<p>
  <img src="docs/screenshots/sign-in.png" width="200" alt="Sign in screen">
  <img src="docs/screenshots/home.png" width="200" alt="Home screen">
</p>

## Counting reps with the camera

```
  front camera --> pose model (on your device) --> 33 joint positions --> rep counter --> "7 of 20"
                        MediaPipe                    never the video         plain code
```

A rep counts only when you reach the working position **and come back**, each held for two frames.
For squats that is the knee angle; for push-ups, the elbow. Squats, lunges, push-ups, dips, sit-ups,
leg raises, jumping jacks, burpees, high knees, mountain climbers and more are counted this way
([`reps.ts`](app/src/lib/reps.ts)), and the database rejects those exercises without a camera proof.

It raises the cost of cheating but does not remove it: the counting runs on your own phone, so a
tampered app could lie. The counter is tested with synthetic joint positions, and on two short stock videos it counted one
and three squats, matching what happens in them. Other moves have not been checked on real footage.

## The voice coach (ElevenLabs)

| Feature | How |
| --- | --- |
| Talk to the coach | An ElevenLabs conversational agent. It calls tools in the app for your real numbers, so it does not invent them |
| "Coach, read it out" | Text-to-speech (`eleven_flash_v2_5`) reads the current exercise from the schedule |
| Saturday reminder | "Deposit for week 3 to stay in the race." |
| Daily check-in | A notification that opens the coach and speaks your standing |

API keys stay in Supabase function secrets; the app only receives a short-lived conversation token
([`coach-tools`](supabase/functions/coach-tools/index.ts),
[`setup-elevenlabs.mjs`](web/setup-elevenlabs.mjs)). Functions only voice sentences they build
themselves, so nobody can use them to speak arbitrary text.

**Current state:** ElevenLabs has disabled free-tier access for our account (`detected_unusual_activity`).
Text-to-speech returns no audio, so the same sentences are read by the device's own voice. The live
conversation connects and is then refused; the app says the coach is unavailable.

## Supabase and the SQL

Supabase holds everything that is not money: accounts, the exercise schedule, teams, the rules of
the week, and a mirror of what the program decided.

### Migrations

| File | What it does |
| --- | --- |
| [`20261127000001_schema.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261127000001_schema.sql) | Profiles and daily activity |
| [`20261127000002_rls_and_rpc.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261127000002_rls_and_rpc.sql) | Row level security and the first functions |
| [`20261128000001_milestones.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000001_milestones.sql) | The daily five: schedule, timers and checks |
| [`20261128000002_onchain.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000002_onchain.sql) | Mirroring on-chain results |
| [`20261128000003_demo_week_expires.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000003_demo_week_expires.sql) | Short weeks expire |
| [`20261128000004_squads_onchain.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000004_squads_onchain.sql) | Earlier squad version (not used now) |
| [`20261128000005_badges.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000005_badges.sql) | Earlier badge table (not used now) |
| [`20261128000006_teams.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql) | **Teams, the weekly cycle, seasons and security** |
| [`20261128000007_camera_reps.sql`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000007_camera_reps.sql) | **Camera proof for reps** |

### Tables

| Table | Holds |
| --- | --- |
| [`teams`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L71-L78) | Name (unique, ignoring case) and invite code |
| [`team_members`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L81-L86) | One team per user, at most eight per team |
| [`team_deposits`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L88-L94) | Who paid for each week, with the transaction |
| [`daily_finishes`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L96-L109) | Place, points and bonus for each finish |
| [`team_results`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L112-L122) | What each member may claim after settlement |
| [`season_champions`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L125-L132) | Winners of each four-week season |
| [`prize_claims`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L134-L141) | Claims, readable only by their owner |

### SQL functions

| Function | Job |
| --- | --- |
| [`current_season_week()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L196-L206) | The week on screen; opens the next one on the rest day |
| [`next_season_week()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L247-L250) | The week still taking deposits |
| [`create_team()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L288-L299), [`join_team()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L304-L310), [`leave_team()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L321-L325) | Membership rules |
| [`start_exercise()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L387-L390), [`finish_exercise()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L410-L413) | Timers and Health Connect checks |
| [`ready_to_complete()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L361-L365) | Refuses a finish before the oracle is asked to sign |
| [`all_time_teams()`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L346-L356) | The all-time scoreboard |

### Some of the queries

**Nobody joins or leaves while their team is racing** ([source](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L278-L286))

```sql
create function team_locked(p_team_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_deposits d join season_weeks w on w.id = d.season_id
    where d.team_id = p_team_id
      and clock_timestamp() >= w.starts_at
      and clock_timestamp() < w.starts_at + make_interval(secs => 6 * w.day_seconds)
  );
$$;
```

**The all-time scoreboard** ([source](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L346-L356))

```sql
create function all_time_teams()
returns table (team_id uuid, name text, points bigint, wins bigint, titles bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name,
    coalesce((select sum(f.points) from daily_finishes f where f.team_id = t.id), 0),
    (select count(*) from team_results r where r.team_id = t.id and r.is_top),
    (select count(*) from season_champions c where c.team_id = t.id)
  from teams t
  where auth.uid() is not null
  order by 5 desc, 4 desc, 3 desc, 2;
$$;
```

**Reps the camera can count must be counted by it** ([source](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000007_camera_reps.sql#L17-L28))

```sql
create function require_camera() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.completed_at is not null and coalesce(new.proof ->> 'source', '') <> 'camera' and exists (
    select 1 from milestone_templates t join season_weeks w on w.id = new.week_id
    where t.plan = (w.week_no - 1) % 4 + 1 and t.day_index = new.day_index
      and t.position = new.position and t.camera and w.kind = 'team'
  ) then
    raise exception 'camera_required';
  end if;
  return new;
end $$;
```

**Row level security: everyone signed in can read the race, only the server writes**
([source](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/migrations/20261128000006_teams.sql#L175-L190))

```sql
alter table teams enable row level security;
alter table team_members enable row level security;
alter table team_deposits enable row level security;
alter table daily_finishes enable row level security;
alter table team_results enable row level security;
alter table season_champions enable row level security;
alter table prize_claims enable row level security;
alter table season_badges enable row level security;
create policy everyone_reads on teams for select to authenticated using (true);
create policy everyone_reads on team_members for select to authenticated using (true);
create policy everyone_reads on team_deposits for select to authenticated using (true);
create policy everyone_reads on daily_finishes for select to authenticated using (true);
create policy everyone_reads on team_results for select to authenticated using (true);
create policy everyone_reads on season_champions for select to authenticated using (true);
create policy own_claims on prize_claims for select to authenticated using (user_id = auth.uid());
create policy own_badges on season_badges for select to authenticated using (user_id = auth.uid());
```

### Edge functions and realtime

| Piece | Job |
| --- | --- |
| [`team`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/team/index.ts) | Deposits, settlement and claims |
| [`complete-milestone`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/complete-milestone/index.ts) | The Solana oracle: records a finish on-chain |
| [`wallet`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/wallet/index.ts) | Links a wallet after it signs a message |
| [`coach-tools`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/coach-tools/index.ts) | ElevenLabs token and speech |
| [`import-plan`](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/functions/import-plan/index.ts) | Firecrawl plan import |
| [Realtime](https://github.com/SamuelDharshi/SquadFit/blob/main/app/src/lib/team.ts) | `useSeasonRealtime` refreshes screens when anyone deposits or finishes |
| [Tests](https://github.com/SamuelDharshi/SquadFit/blob/main/supabase/tests/teams.test.ts) | The rules run against the real migrations in an in-process Postgres |

## Architecture

```mermaid
flowchart LR
  U([Member]) --> APP[Expo app<br/>Android and web]
  APP -- signs --> W[Phantom / Solflare]
  APP --> CAM[Camera + pose model]
  APP --> HC[Health Connect]

  subgraph SB[Supabase]
    DB[(Postgres + RLS<br/>schedule, teams, mirror)]
    FN[Edge functions]
    RT[Realtime]
  end

  subgraph SOL[Solana devnet]
    P[[Teams program]]
    V[(Team vaults)]
    T[(Prize treasury)]
  end

  APP --> DB
  APP --> FN
  RT --> APP
  FN -- oracle --> P
  APP -- member signs --> P
  P --> V
  P --> T
  FN --> EL[ElevenLabs]
  FN --> FC[Firecrawl]
```

```
  TRUSTED (our server)                 DECIDED BY THE PROGRAM
  --------------------------------     ------------------------------------
  "this member did the five"           finish order and points
  who may be added to a team           streak and comeback bonuses
                                       who won, ties, and every payout
                                       when a week can be settled
```

Supabase mirrors results so screens load fast. The chain is the source of truth.

## The Solana program

Anchor, in [`program/programs/teams`](program/programs/teams/src/lib.rs).

| Instruction | Who | What |
| --- | --- | --- |
| `initialize` | Admin, once | Records the oracle and opens the treasury |
| `start_first_week` | Admin | Opens a run of weeks |
| `start_week` | **Anyone**, after the rest day begins | Opens the next week |
| `create_team`, `join_team`, `leave_team` | Admin (member co-signs to join) | Membership, frozen while racing |
| `deposit_stake` | Member | 2 USDC into the team's weekly vault |
| `complete_milestone` | Oracle | Assigns 5/4/3/2/1/0, streak and comeback points |
| `settle_team_week` | Anyone | Winners, bonus, refunds, season standings |
| `settle_global_week` | Anyone | Records the best team |
| `settle_season` | Anyone, after four weeks | Records the champion |
| `claim_team`, `claim_grand`, `claim_season` | Member | Pays out |

Team averages are compared as fractions, so there is no rounding and no advantage to size.

## Proof on devnet

| | |
| --- | --- |
| Teams program | [`4eDLALDSrwJj5eCykTbVjJptadBP6jEkcKhksehzUYVo`](https://explorer.solana.com/address/4eDLALDSrwJj5eCykTbVjJptadBP6jEkcKhksehzUYVo?cluster=devnet) |
| Prize treasury | [`5VPXt1scRrfPBBwMYHJjutEXWgb5kP4kemvamqitXQAF`](https://explorer.solana.com/address/5VPXt1scRrfPBBwMYHJjutEXWgb5kP4kemvamqitXQAF?cluster=devnet) |
| Test USDC mint | [`HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY`](https://explorer.solana.com/address/HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY?cluster=devnet) |
| Deposit of 2 USDC | [transaction](https://explorer.solana.com/tx/5NvJan3wqYX4XDekraiqK7FWJsXeFhcA9GfttvZGReEyRDz1ogCEMdooszW4G4J6cDgPf7rSBgWn22LrbrQycQhj?cluster=devnet) |
| Team winner claims 30 USDC | [transaction](https://explorer.solana.com/tx/3nUwJWsyYmACojcN9Vy2H6wx4nhVwb6ZS7PMHA4hqp3JAphgg2S6fh3JM87YuPa9yWwtm8ZL5n37Xk7MqHz7VUbp?cluster=devnet) |
| Second team’s winner claims 30 USDC | [transaction](https://explorer.solana.com/tx/3d6yH8jL4AwqLzikRiFEjGDfNYXwZmW9UeVyB2pXyVr6skWt25rFAcPyTDu9S5TtvtmwCsygFSt3vufGfLUouj7e?cluster=devnet) |
| Best-team member claims 50 USDC | [transaction](https://explorer.solana.com/tx/o9D95zErnf3HWBYNu7ka1Y3hBZV8F7rhHkkz3LZp4Zj1quopGgxVuGML6ayRisYDsXuP6WhdBXAPuZkJuiYc4vP?cluster=devnet) |
| Another member claims 50 USDC | [transaction](https://explorer.solana.com/tx/5pwcEQwV1f8xt8ZWXdwmMW9iQWgK7znbSMysfNQpuU5KY8oRBVJnE6fh6yuLPYjgAHMNySGRe8o1FP6dFVLajQi4?cluster=devnet) |
| Season champion claims 100 USDC | [transaction](https://explorer.solana.com/tx/4CadDavVyxu16eRAmbegQoXB3vmJaSQFRR2iqVyjsMpw7Uy1ubMEtEx7hSXLkpdzmgrZxwieuEcNriSdZ4EGHCmr?cluster=devnet) |
| Season champion badge minted | [transaction](https://explorer.solana.com/tx/3HWNLcvh2Tx2bzSyjk6nbh8WY4JSS5Yu9VeeMku15SKA3iqSmyAkTDKykBaqxZZAE43nk1S7nSKbxQBKmCb5b5J7?cluster=devnet) |

A whole week with 3-minute days has run on devnet
([script](scripts/e2e-teams.mjs)): two teams of five deposited, raced six days, were settled and
paid, then week 2 opened with harder exercises and the comeback point was awarded.
A full four-week season has also run
([script](scripts/e2e-season.mjs)): four settlements, one champion team, five claims of 100 USDC and
the badge mint.

## Solana dApp Store

| | |
| --- | --- |
| Publisher Portal listing | [https://publish.solanamobile.com/dapp/xyz.squadfit.app](https://publish.solanamobile.com/dapp/xyz.squadfit.app) (opens for the publisher after sign-in) |
| Package | `xyz.squadfit.app` |
| Status | **Draft.** The listing is created; the App NFT is not minted and no release is submitted yet, so the app is not in the store |
| Notes | [docs/dapp-store.md](docs/dapp-store.md) |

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

# Landing page at :3000 and the app at :3000/app
cd .. && npm run web
```

**Program** (Linux or WSL):

```sh
bash program/build.sh test
solana program deploy program/out/teams.so --program-id <keypair> --url devnet
node scripts/setup-teams.mjs    # initialise, fund the treasury and test wallets
node scripts/e2e-teams.mjs      # a week with 3-minute days, about 28 minutes
```

**Website** (Vercel):

```sh
cd app && npx expo export --platform web && cd ..
node web/build-vercel.mjs
npx vercel deploy web/out --prod
```

`supabase/seed.sql` creates test accounts **with a password that is public here**. Load it only into
a throwaway project.

**On Windows:** a space in your user folder breaks the C++ link step (point `ANDROID_HOME` at a
space-free junction), and paths over 260 characters need ninja 1.12+ via `NINJA_PATH`.

### Tests

```sh
cd supabase && npm install && npm test   # rules, SQL, security and the rep counter
cd app && npm run typecheck
bash program/build.sh test               # LiteSVM program tests
```

### Layout

| Path | Contents |
| --- | --- |
| `app/` | Expo app: screens in `app/app/`, logic in `app/src/` |
| `supabase/` | Migrations, seed, edge functions, tests |
| `program/` | Anchor programs and tests (`teams` is current; `squadfit` and `squads` are earlier versions) |
| `scripts/` | Devnet setup and the end-to-end week |
| `landing/`, `web/` | Landing pages, local server and Vercel build |
| `docs/` | Pitch, demo script, screenshots, Anchor reproduction and patch |

## What works and what does not

| | State |
| --- | --- |
| Website and web app on Vercel | Live |
| Deposits, daily race, settlement, claims, week rollover on devnet | Working |
| Four-week season, champion payout and badge | Working; run once on devnet with 3-minute days |
| Camera rep counting | Counted squats correctly on two short stock clips; not tried live or on a phone |
| Voice | ElevenLabs has disabled free-tier access for our account: spoken lines use the device voice, and the live coach call is refused |
| Android release APK | Built and signed for the current app; not yet tried on a phone |
| Sharing results as an image | Works on the web; not yet tried on a phone |

## Every resource we used

| Resource | Used for | Where |
| --- | --- | --- |
| <img src="app/public/brands/usdc.png" width="18" height="18" alt=""> Our own test USDC (SPL, 6 decimals) | Deposits and prizes on devnet | [mint](https://explorer.solana.com/address/HKZXBLpX9w5HB2S1NZCeUjyUZNcboWygUq61WnZWaJAY?cluster=devnet) |
| Anchor 1.2, LiteSVM | The program and its tests | [`program/`](program) |
| `@solana/web3.js`, SPL Token | Building and sending transactions | [`supabase/functions/`](supabase/functions) |
| Token-2022, non-transferable | The season champion badge | [`badge`](supabase/functions/badge/index.ts) |
| MediaPipe Pose Landmarker | Finding body joints on the device | [`posePage.ts`](app/src/lib/posePage.ts) |
| Health Connect | Steps and runs on Android | [`health.ts`](app/src/lib/health.ts) |
| Vercel | Hosting the website and web app | [`build-vercel.mjs`](web/build-vercel.mjs) |
| Fonts: Geist Pixel, Bricolage Grotesque, Space Grotesk, JetBrains Mono | Type | [`app/`](app) |
| Photos from Pexels, videos from Mixkit | Imagery | [credits](docs/media-credits.md) |
| PGlite, Vitest | Database rules tested without a server | [`supabase/tests`](supabase/tests) |

## Sponsor feedback

While building we hit a real problem in Anchor: seeds it cannot describe either break the interface
build or vanish silently. [FEEDBACK.md](FEEDBACK.md) has the reproduction, root cause, a tested
patch and the related open pull requests.

## Timeline

Development started on **26 November 2026**, the day before the event: the first off-chain app and
backend. The Solana programs, the redesign and the team challenge followed during 27–29 November.
Commit dates show when each part was written.

## Licence

[MIT](LICENSE). Photos from Pexels and videos from Mixkit ([credits](docs/media-credits.md)).
Geist Pixel is under the SIL Open Font License. Third-party logos belong to their owners.
