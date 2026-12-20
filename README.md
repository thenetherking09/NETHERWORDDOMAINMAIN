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
- [ ] Supabase schema, RLS and secure server-side authorization
- [ ] Signet authentication and one-time sovereign bootstrap
- [ ] World navigation and spatial renderer
- [ ] Floor, chamber, gallery and administration features
- [ ] Asset inventory and mapping
- [ ] Automated tests and production deployment

The Signet Portal preview does not authenticate users or grant access. Authorization must be implemented and verified on the server before protected areas are enabled.

## Database bootstrap

The consolidated SQL installation is at `database/netherworld_castle_completion.sql`. Review it and run it manually in the intended Supabase project's SQL Editor only after confirming the project reference. It creates the application schema, RLS policies, static castle registry, and new-member provisioning trigger. It does **not** create an Emperor, assign sovereign authority, create a Storage bucket, or create Auth users. The CI-only PostgreSQL test harness is under `database/tests/`.

## Architecture rules

- Canonical world location IDs are permanent.
- The Gallery Wing contains exactly ten corridors.
- Rank, title, permission, authority, chamber appearance and chamber access are independent.
- The Emperor is never auto-appointed through registration or a public signet.
- All protected actions require server-side authorization.
- The castle has no active village, wilderness, combat, trading, quest, or RPG reward systems.
