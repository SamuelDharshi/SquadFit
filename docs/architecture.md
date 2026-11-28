# Architecture

```
 Expo app (Android and web)
 +-------------------------------------------------+
 | screens ---> lib/team.ts                        |
 | camera page: pose model on the device           |
 | Health Connect: runs and steps                  |
 | wallet: Mobile Wallet Adapter / window.phantom  |
 +--------+----------------------------+-----------+
          | auth, SQL, realtime        | signed transactions
          v                            v
 Supabase                        Solana devnet
 +-----------------------+       +-----------------------------+
 | Postgres + RLS        |       | teams program               |
 | schedule, teams,      |       |  Week, Season, Team,        |
 | mirror of results     |       |  TeamWeek                   |
 | edge functions        |------>|  vaults and prize treasury  |
 |  team                 | oracle+-----------------------------+
 |  complete-milestone   |
 |  wallet, badge        |------> ElevenLabs (voice)
 |  coach-tools          |
 |  import-plan          |------> Firecrawl (plans)
 +-----------------------+
```

## Rules of the design

- Secret keys live only in edge function secrets.
- The database decides whether the exercises count; the program decides order, points and money.
- Members sign their own deposits and claims. The server pays the fees.
- Anything on a screen that matters can be checked on Solana Explorer.
