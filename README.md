# Netherworld Castle

An immersive, cinematic Gothic castle experience. The castle is the entire world: entrance, floors, corridors, chambers, galleries, community, Oracle, registry, and imperial administration all exist within one coherent architectural domain.

## Technology foundation

- Next.js 16.5.3
- React 19.3.1
- TypeScript
- Supabase (PostgreSQL 17, Auth, Storage and SSR authentication; canonical schema installed and reconciled)
- Vercel (deployment target; deployment intentionally remains operator-controlled)

## Requirements

- Node.js 22 or later
- npm

## Local setup

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, configure environment variables using the names in `.env.example`. Set `NEXT_PUBLIC_SITE_URL` to the public application origin so Supabase confirmation emails return through `/auth/callback`. Prefer the Supabase publishable key and server-only secret key; legacy anon/service_role keys are listed only for compatibility with existing backups. Never commit real secrets.

## Current implementation status

- [x] Next.js / React / TypeScript foundation and Gothic visual system
- [x] Dark Castle Gate and Signet Portal authentication
- [x] Canonical world-location registry and protected castle directory
- [x] Procedural 3D Gothic room renderer and collision-aware movement
- [x] Keyboard, click-to-move, touch and adaptive navigation
- [x] Cinematic doorway transitions and instant directory travel
- [x] Personal navigation, accessibility, contrast and text-size preferences
- [x] Persistent opt-in atmosphere controls with synthesized wind, bells, torch, chamber and whisper ambience
- [x] Community Hall and Envoy discussions with membership, posts and replies
- [x] Private Oracle reflections and member-owned archive
- [x] Public Royal Registry and official announcements / decrees
- [x] Personal identity, collections, chronicle, connections and account security rooms
- [x] Context-aware household attendants, guides, gallery staff and guards
- [x] Gallery Office media upload, exhibit curation and private Storage access policies
- [x] Granular administration offices for users, chambers, gallery, Oracle, community, broadcasts, moderation, statistics and system atmosphere
- [x] Emperor-only title appointments, separate Empress appointment, rank capacities and administrative permission delegation
- [x] Sovereign-only rank challenge mode configuration, default OFF
- [x] Audited account status controls with permanent Emperor account protection
- [x] One-time secret-protected sovereign bootstrap endpoint
- [x] Build a resumable, dry-run-first importer for the legacy OTM image and Git LFS video archive (actual transfer remains an operator-run step)
- [x] Connect sovereign lighting, time-of-day, fog and weather profiles to the live 3D renderer
- [x] Canonical 39-table PostgreSQL schema installed in the configured Supabase project
- [x] All 39 public tables protected by RLS; security and performance advisors clean at last check
- [x] Exactly ten gallery corridors, eight nobility ranks, 17 titles, nine granular admin permissions and 24 capacity configurations seeded
- [x] Private one-time sovereign bootstrap implementation; service-role-only public RPC wrapper
- [x] Automated PostgreSQL schema/RLS assertions
- [x] Production-server HTTP security smoke tests
- [x] Desktop and mobile Chromium browser acceptance tests for Signet entry, route protection and responsive layout
- [ ] Operator configures Vercel environment variables and deploys

The Signet Portal uses Telegram Login Widget identity verification and Supabase SSR sessions. The server validates Telegram's HMAC signature and a ten-minute authentication window before linking the Telegram account to a Supabase Auth member. New members are provisioned as Commoner with a personal chamber; registration never grants sovereign or administrative authority. A server-only Telegram bot notification is sent to the configured owner chat after successful sign-in. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `TELEGRAM_TOKEN`, and either `TELEGRAM_PERSONAL_CHAT_ID` or `TELEGRAM_CHAT_ID`. In BotFather, configure the Login Widget domain as the exact production hostname. Apply `database/migrations/20261220_telegram_signet_auth.sql` once before enabling Telegram login. The identity-link table is inaccessible to browser roles. The one-time bootstrap endpoint is `POST /api/bootstrap/emperor`; it requires a verified member session, the exact sovereign signet, a 32+ character `NETHER_EMPEROR_BOOTSTRAP_KEY`, and a server-only Supabase secret key. The public bootstrap RPC is invoker-only and executable solely by `service_role`; its implementation resides in the private schema. Protected room access and administrative actions are checked server-side and again by database row-level security or guarded database procedures.


## Database bootstrap

The canonical SQL installation is at `database/netherworld_castle_completion.sql`. It is installed in the connected Supabase project (`fjipcfsdbwxtkptxsvyy`) and defines the 39-table application schema, RLS policies, static castle registry, new-member provisioning trigger, and private `castle-media` Storage bucket. The previous incompatible schema was reconciled and retired after its non-empty settings and gallery records were migrated. There are currently no Auth users or member profiles, and no Emperor has been appointed. Do not rerun the initial-install SQL against the already initialized project. The CI-only PostgreSQL test harness is under `database/tests/`.

## Legacy media archive import

The preserved repository contains 700 JPEG images in `gallery/Otm/` (about 150 MiB) and 175 MP4 Git LFS pointer files under `gallery/Otm/Clips/`. The importer maps this legacy material into the existing OTM corridor without publishing it automatically.

1. Configure `NEXT_PUBLIC_SUPABASE_URL` and the server-only `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) in `.env.local`. Never expose the secret key to a browser or commit it.
2. Run `npm run media:import:legacy` for a dry run.
3. After checking the target Supabase project and the reported totals, run `npm run media:import:legacy -- --apply`.
4. Imported exhibits are created as `ARCHIVED`; their media assets remain `PRIVATE`. Review them in the Gallery Office and publish selected exhibits individually.
5. The 175 MP4 entries are Git LFS pointers, not playable MP4 bytes in the Git tree. To include them, clone the repository, run `git lfs install` and `git lfs pull`, then run `npm run media:import:legacy -- --apply --include-clips` from the repository root. The importer refuses to upload an unresolved LFS pointer.

The importer is resumable: it checks existing media metadata and storage paths before creating records. It uses the Supabase server-only secret key and uploads directly into the private `castle-media` bucket.

## Architecture rules

- Canonical world location IDs are permanent.
- The Gallery Wing contains exactly ten corridors.
- Rank, title, permission, authority, chamber appearance and chamber access are independent.
- The Emperor is never auto-appointed through registration or a public signet.
- All protected actions require server-side authorization.
- The castle has no active village, wilderness, combat, trading, quest, or RPG reward systems.


## NetherSpirit Telegram operations

The existing `@NetherSpirit_bot` is the Castle's single Telegram operator. Its webhook backend handles Telegram Signet authentication, owner notifications, direct messages, media/purchase submissions, and relevant activity in explicitly allowlisted groups/channels. It runs on the existing Vercel application; Telegram Business is not required.

See [Telegram operations setup](docs/telegram-operations.md) for required environment variables, BotFather settings, group/channel permissions, webhook registration and privacy boundaries. The separate `thenetherking09/Netherspirit` GitHub repository is maintained as a source backup only and must not be deployed with the same bot token while the production Castle webhook is active.
