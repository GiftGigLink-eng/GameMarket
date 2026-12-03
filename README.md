# GameMarket

A global marketplace where gamers hire coaches, designers, video editors, event organisers and community managers. GameMarket is independent: **not** Gaming Hub, a launcher, an emulator, a wallet or a betting product.

> **Payments, wallets, escrow and payouts are deferred.** A price is informational; an **order is a workflow record, not proof of payment**. The UI says so wherever it matters.

> **Release candidate — not fully verified.** `npm ci`, the real `typecheck`, Vitest, the Vite build and the Firestore emulator rules tests could **not** be run in the build environment (no npm registry, no emulator). See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Run the commands under "Verify" on your machine first.

## What's in this release
- Dark/purple mobile-first UI with a 5-item bottom nav (Home, Marketplace, Orders, Messages, Account) and a desktop top nav.
- Welcome/Auth, Home, Marketplace (category/country/sort/search), Service details, Provider profile, Orders (tabs + progress tracker), Messages (unread dots + conversation), Account, Seller Studio (onboarding, listings, orders, verification request), Settings (country, language, locale, time zone), Help, About, Admin (reports, verification, restrictions, audit log).
- Global: ISO country selection and filter, ISO 4217 currency with explicit code and **no conversion**, locale-aware dates/numbers, deadlines shown in each viewer's time zone, English catalogue with fallback so more languages can be added in `src/lib/i18n.ts`.
- Trust: verified badge only when an admin-written `provider_verifications/{uid}` record exists; individual vs business providers; provider onboarding (country, type, policy acceptance) required before publishing; reports; append-only moderation log; account restrictions; admin only through a custom claim; ratings are real aggregates changed only together with a real review.
- No images are uploaded (Storage needs Blaze). No phone numbers are collected.

## Stack
React 19, TypeScript, Vite, Tailwind 4, Firebase Auth + Firestore (client SDK), Vitest. Spark plan only: no Functions, Run or Storage.

## Setup
```bash
npm install     # creates package-lock.json (none shipped; commit it), then use npm ci
npm run dev
```
Firebase config for `gamemarket-72f54` is in `firebase-applet-config.json`; the app refuses to start against the Gaming Hub project. Never commit service-account keys.

### Firebase steps (manual — nothing is deployed for you)
If the marketplace shows a permission error while signed out, the **rules have not been published** to `gamemarket-72f54`.
1. Authentication → enable **Email/Password**.
2. Firestore Console → Rules → paste `firestore.rules` → Publish. (Or `npx firebase-tools deploy --only firestore:rules,firestore:indexes --project gamemarket-72f54`.)
3. Firestore → Indexes → create those in `firestore.indexes.json` (or deploy them). Queries fail with "requires an index" until built.
4. First admin (only trusted path): `node scripts/set-admin-claim.mjs you@example.com` with a local service-account key (`GOOGLE_APPLICATION_CREDENTIALS`), then sign out/in.

## Verify (on your machine)
`npm ci` → `npm run typecheck` → `npm test` → `npm run test:rules` (needs Java 21+) → `npm run build`.

## Layout
`src/app` (context, routing) · `src/screens` · `src/components` · `src/lib` (validation, services, i18n, international, routes) · `firestore.rules` · `firestore.indexes.json` · `tests/` · `scripts/set-admin-claim.mjs` · `docs/ARCHITECTURE.md`.

## Known limitations
Search filters loaded results only; the conversation ID order is client-enforced (duplicate threads are possible, harmless); a restricted provider cannot finish an in-flight order (admin follow-up needed); a deadline set at exactly 90 days can be rejected if the device clock is ahead; Admin cannot read private messages.
