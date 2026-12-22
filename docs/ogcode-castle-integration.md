# OGCODE → Netherworld Castle integration map

Source repository: `thenetherking09/NETHERWORDDOMAINOGCODE` (`main`)

Target repository: `thenetherking09/NETHERWORLDDOMAINMAIN`

Integration branch: `feature/ogcode-castle-integration`

## Preserved and adapted

| OGCODE concept | Castle implementation |
| --- | --- |
| Nexus home dashboard, side lore, title reveal, portal cards | Authenticated Grand Hall dashboard in `components/workspace/OGPortalGrid.tsx` and `app/ogcode-castle.css` |
| Original Signet identity prompt | Secure Signet authentication remains in `/realm`; the old browser-local name prompt is not restored |
| Archive / gallery portal | Gallery Wing at `/gallery`, backed by the existing ten canonical corridors and private media storage |
| Oracle portal | `/oracle`, backed by member-owned Oracle entries and reflective prompts |
| Messenger / social portal | Community Hall at `/community` and Envoy Walkway at `/contacts` |
| Grimoire / saved material concept | Basement Personal Archive and Saved Collections |
| Original audio toggle and atmosphere | Member-controlled `AmbientAudioDock`; audio remains silent until explicitly started |
| Contact and Telegram transmission | Existing authenticated contact messaging and secured Telegram API routes |

## Legacy findings

- OGCODE has only one gallery asset folder, `gallery/Otm`; the new application already models the required ten Gallery Wing corridors. The other nine should remain database-backed collections rather than being fabricated from missing legacy folders.
- OGCODE's Oracle HTML references `js/oracle-core.js`, but that file is absent from the OGCODE repository tree. Its `JS/oracle.js` is a large data-definition file, not the missing page controller. The current secure, reflective Oracle implementation is retained instead of importing an incomplete legacy runtime.
- OGCODE's older home page uses browser-local `localStorage` identity and relative paths that do not match its uppercase `CSS` and `JS` directory names. Neither the local identity shortcut nor those broken paths are carried into the Next.js application.
- OGCODE's audio files are not present in the target repository. The target's synthesized, opt-in castle ambience is retained rather than introducing a cross-repository dependency.

## Database / SQL decision

This integration changes presentation and routes, not the database contract. The target already contains:
- the ten canonical Gallery Wing corridors and their accent identities;
- the Community Hall and Envoy Notice Room records;
- Oracle configuration and member-owned Oracle entries;
- member preferences and atmosphere settings;
- Signet recovery-key storage and server-side permission checks.

Therefore, **no additional SQL migration is required for this OGCODE presentation integration**. Do not rerun the first-install schema file against an already-installed database. Existing canonical schema and migrations remain the database source of truth. If a later feature adds tables, columns, indexes or seed data, it will receive a separate, forward-only migration.
