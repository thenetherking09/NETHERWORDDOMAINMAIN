# Netherworld Castle

An immersive, cinematic Gothic castle experience. The castle is the entire world: entrance, floors, corridors, chambers, galleries, community, Oracle, registry, and imperial administration all exist within one coherent architectural domain.

## Technology foundation

- Next.js 16.5.3
- React 19.3.1
- TypeScript
- Supabase (PostgreSQL, Auth and Storage; SSR authentication integrated, schema pending manual installation)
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
- [x] Signet Portal email/password authentication with server actions
- [x] Canonical world-location registry foundation
- [x] Supabase SSR browser/server clients and Next.js session-refresh proxy
- [x] Signet Portal email/password sign-in and registration server actions
- [x] Initial database schema, RLS policies and Commoner-only account provisioning
- [x] One-time secret-protected sovereign bootstrap endpoint
- [ ] Protected administrative operations and permission-management interface
- [x] Protected castle directory and server-checked room quick travel
- [x] Procedural 3D Gothic room renderer
- [x] Click-to-move, keyboard walking, touch controls and collision bounds
- [x] Instant directory travel and cinematic doorway transitions
- [x] Personal movement, transition, contrast, text-scale and reduced-motion preferences
- [ ] Ambient audio playback and explicit sound controls
- [ ] Room-specific features, gallery content and media asset integration
- [ ] NPC interactions and Oracle / Community user interfaces
- [ ] Protected administrative operations and title-management interface
- [ ] Full test pass and production deployment

The Signet Portal uses Supabase SSR when environment keys are configured. New registrations are provisioned by the SQL auth trigger as Commoner with a personal chamber; registration does not grant sovereign or administrative authority. The one-time bootstrap endpoint is `POST /api/bootstrap/emperor`; it requires a verified member session, the exact sovereign signet, a 32+ character `NETHER_EMPEROR_BOOTSTRAP_KEY`, and a server-only Supabase secret key. It cannot be called by the browser using a publishable key. Room entry is checked server-side against active account status, rank, title, chamber access, delegated permissions and sovereign authority. The remaining work is to connect each room to its full feature content, integrate the existing media library, and complete administrative workflows.

## Database bootstrap

The consolidated SQL installation is at `database/netherworld_castle_completion.sql`. Review it and run it manually in the intended Supabase project's SQL Editor only after confirming the project reference. It creates the application schema, RLS policies, static castle registry, and new-member provisioning trigger. It does **not** create an Emperor, assign sovereign authority, create a Storage bucket, or create Auth users. The CI-only PostgreSQL test harness is under `database/tests/`.

## Architecture rules

- Canonical world location IDs are permanent.
- The Gallery Wing contains exactly ten corridors.
- Rank, title, permission, authority, chamber appearance and chamber access are independent.
- The Emperor is never auto-appointed through registration or a public signet.
- All protected actions require server-side authorization.
- The castle has no active village, wilderness, combat, trading, quest, or RPG reward systems.
