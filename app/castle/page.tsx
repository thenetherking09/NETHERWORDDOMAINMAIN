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

      <section className="castle-welcome">
        <div className="castle-welcome-copy">
          <p className="eyebrow">FIRST FLOOR · CENTRAL ORIENTATION</p>
          <h1>The Grand<br /><em>Hall.</em></h1>
          <p>
            The heart of the domain. From here, the castle unfolds through
            its chambers, galleries, corridors and imperial levels.
          </p>
          <Link className="gate-action castle-enter-room" href="/castle/locations/FIRST_GRAND_HALL">
            <span>Stand in the Grand Hall</span>
            <span className="action-arrow" aria-hidden="true">↗</span>
          </Link>
        </div>
        <div className="castle-hall-illustration" aria-hidden="true">
          <div className="hall-moon" />
          <div className="hall-arch hall-arch-back" />
          <div className="hall-arch hall-arch-front" />
          <div className="hall-pillar hall-pillar-left" />
          <div className="hall-pillar hall-pillar-right" />
          <div className="hall-floor" />
          <div className="hall-light hall-light-left" />
          <div className="hall-light hall-light-right" />
        </div>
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
