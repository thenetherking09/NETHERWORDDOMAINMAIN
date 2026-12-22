# OGCODE to Netherworld Castle integration

Reference repository: [NETHERWORDDOMAINOGCODE](https://github.com/thenetherking09/NETHERWORDDOMAINOGCODE)

The OG repository is the visual and interaction reference. Its legacy static HTML is not copied wholesale into the Next.js application: the same recognizable composition is reimplemented with the current server-rendered routes, Supabase data model, and authorization checks.

## Feature mapping

| OGCODE source | Castle destination | Integration rule |
| --- | --- | --- |
| `HTML/index.html` + `CSS/index.css` | Public Dark Castle Gate and authenticated Castle Nexus | Preserve the atmospheric image-led layout and 2×2 portal composition; replace local-only identity with the authenticated Signet. |
| `HTML/gallery.html` + `CSS/gallery.css` + `JS/gallery.js` | Second Floor Gallery Wing | Preserve archive browsing and immersive presentation through the database-backed ten-corridor gallery. Keep the ten registered corridors authoritative. |
| `HTML/oracle.html` + `CSS/oracle.css` + `JS/oracle.js` | First Floor Oracle Walkway and Oracle Archive | Preserve the dedicated Oracle destination and archive concept. Use the current reflective Oracle and member-owned records; do not restore the old RPG/tribute generator loops. |
| `HTML/contact.html` + `JS/contact.js` | First Floor Envoy Walkway, Community Hall, and Contacts | Keep contact and Telegram integrations behind current server endpoints and authenticated identity. |
| `JS/global.js` | Castle layout and AmbientAudioDock | Retain opt-in ambience and cinematic navigation; never autoplay sound. |
| `bg/*.webp`, gallery artwork, and sound assets | Public entrance, Nexus portals, and gallery media pipeline | Reuse preserved original artwork. Keep media private in Supabase until explicitly curated and published. |

## Castle route structure

- `/`: public Dark Castle Gate.
- `/realm`: Signet authentication and recovery.
- `/castle`: authenticated Nexus and floor directory.
- `/castle/locations/[locationId]`: server-protected room router and room feature panels.
- `/workspace`: compatibility redirect to `/castle`.
- `/gallery`, `/oracle`, and `/contacts`: existing feature destinations linked from the Nexus.

## Security and data rules

- Supabase Auth remains the identity provider; browser localStorage is not an authority source.
- Every room is checked server-side using the canonical location registry and access rules.
- Rank, title, permissions, authority, chamber appearance, and chamber access remain independent.
- The Emperor bootstrap stays protected by the existing server-only secret.
- The existing canonical SQL remains `database/netherworld_castle_completion.sql`. This UI/route integration introduces no new database tables or policies, so no additional production SQL migration is required.
