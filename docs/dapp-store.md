# Publishing to the Solana dApp Store

Based on [docs.solanamobile.com](https://docs.solanamobile.com/dapp-store/submit-new-app.md), read on
28 November 2026. Review takes about **3–4 business days**.

Read the [Publisher Policy](https://solanamobile.com/publisher-policy-web) first. The app involves
staking test tokens on fitness goals, so check its rules on wagering and crypto before submitting.

## Ready in this repo

| Needed | File |
| --- | --- |
| Signed release APK (arm64-v8a, `xyz.squadfit.app`) | built into `release/` (not in git) |
| Icon 512×512, no transparency | `docs/store/icon-512.png` |
| Banner 1200×600 | `docs/store/banner-1200x600.png` |
| Screenshots 1080×1920 | `docs/store/screen-1.png` to `screen-5.png` |
| Privacy policy and terms | `landing/privacy.html`, `landing/terms.html` |

**Back up the signing key** (`.jdk/keys/squadfit-release.keystore` and its `.pass` file). Without it
you can never update the app.

## You need to do

1. **Put the website online** on public HTTPS (for example Vercel or GitHub Pages) so that the home
   page, `/privacy` and `/terms` open for anyone. The portal checks each link.
2. Create a **new wallet** used only for publishing, with a little SOL (real, not devnet).
3. Sign up at <https://publish.solanamobile.com> and verify your email.
4. Create a publisher profile (individual) and complete **KYC**.
5. Connect the publisher wallet. Every later update needs this same wallet.
6. Add the app:
   - Name: `SquadFit` (max 25 characters)
   - Short description: `Daily fitness race and squad stakes on Solana` (max 50)
   - Package name: `xyz.squadfit.app` (must match exactly; cannot be changed)
   - Icon, banner, screenshots, website, support email, terms and privacy links
7. Save and approve the transaction that mints the app NFT.
8. **Releases → New Version**: upload the APK, fill "What's New", submit and sign.

## Long description

SquadFit puts something on the line for your weekly goal. Do the day's five exercises before others
to score points, pledge test USDC on your step goal, and vouch for friends. Two Solana programs hold
the stakes, assign the ranks and pay the winners. Devnet only: no real money.

## What's New (1.0.0)

First release: daily race, squads with pledges and vouching, step sync, voice coach, plan import.

## Before submitting for real

This build is a devnet prototype with demo sign-in buttons. For a public listing, set
`EXPO_PUBLIC_DEMO_MODE=0` and rebuild, and use your own Supabase project settings.
