import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { signOutAction } from "@/app/realm/actions";
import {
  canEnterStaticLocation,
  loadMemberContext,
} from "@/lib/world/server-access";
import {
  createMemberChamberLocation,
  WORLD_LOCATIONS,
  type CastleFloor,
  type WorldLocation,
} from "@/lib/world/locations";

export const dynamic = "force-dynamic";

const FLOORS: { code: CastleFloor; name: string; description: string }[] = [
  {
    code: "BASEMENT",
    name: "The Chamber of Souls",
    description: "Your identity, personal archive, preferences and private chamber.",
  },
  {
    code: "FIRST",
    name: "The Grand Hall",
    description: "Reception, the public registry, Oracle, Envoy Walkway and community.",
  },
  {
    code: "SECOND",
    name: "The Gallery Wing",
    description: "Ten gallery corridors and the chambers of the upper nobility.",
  },
  {
    code: "THIRD",
    name: "The Imperial Sanctum",
    description: "The sovereign level and explicitly authorized administration.",
  },
];

function RoomTile({
  location,
  accessible,
}: {
  location: WorldLocation;
  accessible: boolean;
}) {
  const content = (
    <>
      <span className="room-tile-kind">{location.kind}</span>
      <span className="room-tile-name">{location.name}</span>
      <span className="room-tile-status">
        {accessible ? "ACCESSIBLE" : "RESTRICTED"}
      </span>
    </>
  );

  return accessible ? (
    <Link
      className="room-tile"
      href={`/castle/locations/${encodeURIComponent(location.id)}`}
    >
      {content}
      <span className="room-tile-arrow" aria-hidden="true">↗</span>
    </Link>
  ) : (
    <div className="room-tile room-tile-locked" aria-disabled="true">
      {content}
      <span className="room-tile-lock" aria-hidden="true">⌑</span>
    </div>
  );
}

export default async function CastleDirectoryPage() {
  if (!hasSupabasePublicConfig()) redirect("/realm");

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) redirect("/realm");

  const member = await loadMemberContext(supabase, claims.sub);
  if (!member) redirect("/realm?error=member-record-missing");

  if (!member.accountActive) {
    return (
      <main className={`castle-shell ${member.colorContrast === "HIGH" ? "contrast-high" : ""} text-scale-${member.textScale.toLowerCase()}`}>
        <header className="castle-topbar">
          <Link className="castle-wordmark" href="/">NETHERWORLD DOMAIN</Link>
          <span className="castle-topbar-status">ACCESS RESTRICTED</span>
        </header>
        <section className="castle-restricted">
          <p className="eyebrow">THE DOMAIN · ACCOUNT STATUS</p>
          <h1>Access<br /><em>Suspended.</em></h1>
          <p>Your account is not currently authorized to enter the castle.</p>
          <form action={signOutAction}>
            <button className="auth-button auth-button-secondary" type="submit">Release Signet</button>
          </form>
        </section>
      </main>
    );
  }

  const { data: registeredRooms, error: registryError } = await supabase
    .from("world_locations")
    .select("location_id")
    .eq("is_active", true);

  if (registryError || !registeredRooms) redirect("/realm?error=registry-unavailable");

  const activeLocationIds = new Set(
    registeredRooms.map((room) => room.location_id),
  );
  const personalChamber = createMemberChamberLocation(member.memberId);
  const firstFloorRooms = WORLD_LOCATIONS.filter(
    (room) => room.floor === "FIRST" && activeLocationIds.has(room.id),
  );
  const secondFloorRooms = WORLD_LOCATIONS.filter(
    (room) => room.floor === "SECOND" && activeLocationIds.has(room.id),
  );
  const thirdFloorRooms = WORLD_LOCATIONS.filter(
    (room) => room.floor === "THIRD" && activeLocationIds.has(room.id),
  );
  const basementRooms = WORLD_LOCATIONS.filter(
    (room) => room.floor === "BASEMENT" && activeLocationIds.has(room.id),
  );

  const groups: Record<CastleFloor, WorldLocation[]> = {
    ENTRANCE: [],
    BASEMENT: basementRooms,
    FIRST: firstFloorRooms,
    SECOND: secondFloorRooms,
    THIRD: thirdFloorRooms,
  };

  return (
    <main className={`castle-shell ${member.colorContrast === "HIGH" ? "contrast-high" : ""} text-scale-${member.textScale.toLowerCase()}`}>
      <header className="castle-topbar">
        <Link className="castle-wordmark" href="/">NETHERWORLD DOMAIN</Link>
        <div className="castle-member-strip">
          <span>{member.titleDisplay}</span>
          <span className="castle-strip-divider" />
          <strong>{member.displayName}</strong>
        </div>
        <form action={signOutAction}>
          <button className="castle-signout" type="submit">Release Signet</button>
        </form>
      </header>

      <section className="og-nexus" aria-labelledby="og-nexus-title">
        <aside className="og-nexus-aside og-nexus-left">
          <p>THE CASTLE ENDURES.</p>
          <p>THE SIGNET REMEMBERS.</p>
          <p>EVERY DOOR HAS ITS PLACE.</p>
        </aside>
        <div className="og-nexus-main">
          <header className="og-nexus-heading">
            <p className="eyebrow">THE NETHERWORLD DOMAIN · FIRST FLOOR ORIENTATION</p>
            <h1 id="og-nexus-title">NEXUS OF<br /><em>NETHERWORLD CASTLE</em></h1>
            <p className="og-signet-display">THE ARCHIVE RECOGNIZES: {member.displayName.toUpperCase()}</p>
          </header>
          <nav className="og-portal-grid" aria-label="Principal castle portals">
            <Link className="og-portal-card og-portal-chamber" href="/castle/locations/BASEMENT_CHAMBER_OF_SOULS">
              <span className="og-portal-rune" aria-hidden="true">∆‡Ω⚚⊗</span>
              <span className="og-portal-kicker">BASEMENT · PRIVATE DOMAIN</span>
              <strong>CHAMBER OF SOULS</strong>
              <span className="og-portal-action">ENTER YOUR CHAMBER ↗</span>
            </Link>
            <Link className="og-portal-card og-portal-gallery" href="/gallery">
              <span className="og-portal-rune" aria-hidden="true">⊗Ω‡</span>
              <span className="og-portal-kicker">SECOND FLOOR · TEN CORRIDORS</span>
              <strong>GALLERY WING</strong>
              <span className="og-portal-action">ENTER THE COLLECTIONS ↗</span>
            </Link>
            <Link className="og-portal-card og-portal-oracle" href="/oracle">
              <span className="og-portal-rune" aria-hidden="true">⚚⊗‡</span>
              <span className="og-portal-kicker">FIRST FLOOR · REFLECTION</span>
              <strong>ORACLE WALKWAY</strong>
              <span className="og-portal-action">CONSULT THE ORACLE ↗</span>
            </Link>
            <Link className="og-portal-card og-portal-envoy" href="/contacts">
              <span className="og-portal-rune" aria-hidden="true">∆‡Ω</span>
              <span className="og-portal-kicker">FIRST FLOOR · COMMUNITY</span>
              <strong>ENVOY WALKWAY</strong>
              <span className="og-portal-action">OPEN YOUR CONNECTIONS ↗</span>
            </Link>
          </nav>
        </div>
        <aside className="og-nexus-aside og-nexus-right">
          <p>THE ORACLE IS QUIET.</p>
          <p>THE HALLS ARE OPEN.</p>
          <p>THE IMPERIAL DOORS REMAIN GUARDED.</p>
        </aside>
      </section>

      <section className="castle-directory" aria-labelledby="directory-title">
        <div className="castle-section-heading">
          <div>
            <p className="eyebrow">THE REGISTERED WORLD</p>
            <h2 id="directory-title">Castle Directory</h2>
          </div>
          <span className="directory-count">{activeLocationIds.size} REGISTERED LOCATIONS</span>
        </div>

        <div className="personal-chamber-card">
          <div>
            <span className="room-tile-kind">YOUR PRIVATE DOMAIN</span>
            <h3>Personal Chamber</h3>
            <p>Identity, collections, history, connections, preferences and security.</p>
          </div>
          <Link
            className="gate-action"
            href={`/castle/locations/${encodeURIComponent(personalChamber.id)}`}
          >
            <span>Enter Your Chamber</span>
            <span className="action-arrow" aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="floor-directory">
          {FLOORS.map((floor) => {
            const rooms = groups[floor.code];
            const accessibleCount = rooms.filter((room) =>
              canEnterStaticLocation(member, room.id),
            ).length;

            return (
              <section className="floor-section" key={floor.code}>
                <div className="floor-heading">
                  <div>
                    <span className="floor-kicker">{floor.code} LEVEL</span>
                    <h3>{floor.name}</h3>
                    <p>{floor.description}</p>
                  </div>
                  <span className="floor-access-count">
                    {accessibleCount} / {rooms.length} OPEN
                  </span>
                </div>
                <div className="room-grid">
                  {rooms.map((room) => (
                    <RoomTile
                      key={room.id}
                      location={room}
                      accessible={canEnterStaticLocation(member, room.id)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </section>

      <footer className="castle-footer">
        <span>ONE DOMAIN · ONE ARCHITECTURE</span>
        <span>IDENTITY VERIFIED · ACCESS CHECKED PER ROOM</span>
      </footer>
    </main>
  );
}
