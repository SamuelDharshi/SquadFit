# Architecture

```
 Android phone (Expo dev build)
 ┌───────────────────────────────────────────────┐
 │ Screens ──► ChainService ──► MockChainService │      later: SolanaChainService
 │ Health Connect sync (on open, background)     │             ──► Anchor program
 │ Coach: ElevenLabs session + client tools      │
 └───────┬──────────────────────────────┬────────┘
         │ Auth, RPC, Realtime          │ WebRTC audio
         ▼                              ▼
 Supabase                           ElevenLabs agent
 ┌───────────────────────────────┐        ▲
 │ Postgres + Row Level Security │        │ token, text-to-speech
 │ SQL functions: create/join,   │        │
 │   pledge, vouch, settle apply │        │
 │ Edge functions:               │────────┘
 │   sync-activity               │
 │   weekly-progress             │
 │   settle-week ─ settlement.ts │
 │   coach-tools                 │
 │   import-plan ────────────────┼──────► Firecrawl
 └───────────────────────────────┘
```

## Rules of the design

- API keys live only in edge function secrets.
- Members cannot write pledges, vouches, streaks or settlements directly. SQL functions enforce
  the rules, and only the service role can apply a settlement.
- Settlement is computed by a pure module and applied in one transaction, once per squad and week.
- Squad-mates see names and weekly totals, never each other's body measurements or daily rows.
- The leaderboard listens to a content-free `squad_pings` row, then refetches totals.
