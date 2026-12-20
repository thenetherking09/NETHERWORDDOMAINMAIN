# Netherworld Castle

An immersive, cinematic Gothic castle experience. The castle is the entire world: entrance, floors, corridors, chambers, galleries, community, Oracle, registry, and imperial administration all exist within one coherent architectural domain.

## Technology foundation

- Next.js 16.5.3
- React 19.3.1
- TypeScript
- Supabase (database, authentication, storage; integration to be added)
- Vercel (deployment; new project to be linked)

## Requirements

- Node.js 22 or later
- npm

## Local setup

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, configure environment variables using the names in `.env.example`. Prefer the Supabase publishable key and server-only secret key; legacy anon/service_role keys are listed only for compatibility with existing backups. Never commit real secrets.

## Current implementation status

- [x] Next.js / React / TypeScript foundation
- [x] Dark Gothic visual foundation
- [x] Dark Castle Gate entrance preview
- [x] Signet Portal preview (not yet authenticated)
- [x] Canonical world-location registry foundation
- [x] Supabase SSR browser/server clients and Next.js session-refresh proxy
- [x] Signet Portal email/password sign-in and registration server actions
- [x] Initial database schema, RLS policies and Commoner-only account provisioning
- [x] One-time secret-protected sovereign bootstrap endpoint
- [ ] Protected administrative operations and permission-management interface
- [x] Protected castle directory and server-checked room quick travel
- [ ] Physical movement controls and spatial renderer
- [ ] Floor, chamber, gallery and administration features
- [ ] Asset inventory and mapping
- [ ] Automated tests and production deployment

The Signet Portal uses Supabase SSR when environment keys are configured. New registrations are provisioned by the SQL auth trigger as Commoner with a personal chamber; registration does not grant sovereign or administrative authority. The one-time bootstrap endpoint is `POST /api/bootstrap/emperor`; it requires a verified member session, the exact sovereign signet, a 32+ character `NETHER_EMPEROR_BOOTSTRAP_KEY`, and a server-only Supabase secret key. It cannot be called by the browser using a publishable key. The full world access system is still being implemented, and protected areas remain disabled until server-side authorization is complete.

## Database bootstrap

The consolidated SQL installation is at `database/netherworld_castle_completion.sql`. Review it and run it manually in the intended Supabase project's SQL Editor only after confirming the project reference. It creates the application schema, RLS policies, static castle registry, and new-member provisioning trigger. It does **not** create an Emperor, assign sovereign authority, create a Storage bucket, or create Auth users. The CI-only PostgreSQL test harness is under `database/tests/`.

## Architecture rules

- Canonical world location IDs are permanent.
- The Gallery Wing contains exactly ten corridors.
- Rank, title, permission, authority, chamber appearance and chamber access are independent.
- The Emperor is never auto-appointed through registration or a public signet.
- All protected actions require server-side authorization.
- The castle has no active village, wilderness, combat, trading, quest, or RPG reward systems.
