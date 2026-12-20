import Link from "next/link";
import { RoomSceneCanvas } from "@/components/world/RoomSceneCanvas";
import { DoorwayLink } from "@/components/world/DoorwayLink";
import { PreferencesPanel } from "@/components/world/PreferencesPanel";
import { GalleryCorridorPanel } from "@/components/world/GalleryCorridorPanel";
import { CommunityHallPanel } from "@/components/world/CommunityHallPanel";
import { OracleChamberPanel } from "@/components/world/OracleChamberPanel";
import { AnnouncementHallPanel } from "@/components/world/AnnouncementHallPanel";
import { ResidentGuidePanel } from "@/components/world/ResidentGuidePanel";
import { RoyalRegistryPanel } from "@/components/world/RoyalRegistryPanel";
import { ProfileChamberPanel } from "@/components/world/ProfileChamberPanel";
import { PersonalCollectionsPanel } from "@/components/world/PersonalCollectionsPanel";
import { PersonalChroniclePanel } from "@/components/world/PersonalChroniclePanel";
import { PersonalArchivePanel } from "@/components/world/PersonalArchivePanel";
import { ImperialChamberPanel } from "@/components/world/ImperialChamberPanel";
import { ConnectionChamberPanel } from "@/components/world/ConnectionChamberPanel";
import { SecurityChamberPanel } from "@/components/world/SecurityChamberPanel";
import { BroadcastOfficePanel } from "@/components/world/BroadcastOfficePanel";
import { DecreeChamberPanel } from "@/components/world/DecreeChamberPanel";
import { NobilityOfficePanel } from "@/components/world/NobilityOfficePanel";
import { OracleOfficePanel } from "@/components/world/OracleOfficePanel";
import { CommunityOfficePanel } from "@/components/world/CommunityOfficePanel";
import { GalleryOfficePanel } from "@/components/world/GalleryOfficePanel";
import { ChamberOfficePanel } from "@/components/world/ChamberOfficePanel";
import { SystemAtelierPanel } from "@/components/world/SystemAtelierPanel";
import { SecurityOfficePanel } from "@/components/world/SecurityOfficePanel";
import { UserRegistryOfficePanel } from "@/components/world/UserRegistryOfficePanel";
import { StatisticsOfficePanel } from "@/components/world/StatisticsOfficePanel";
import { RealmControlPanel } from "@/components/world/RealmControlPanel";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { signOutAction } from "@/app/realm/actions";
import {
  canEnterLocation,
  loadMemberContext,
} from "@/lib/world/server-access";
import {
  createMemberChamberLocation,
  getWorldLocation,
} from "@/lib/world/locations";
import { getAdjacentConnections } from "@/lib/world/connections";
import { getGalleryCorridor } from "@/lib/world/galleries";

export const dynamic = "force-dynamic";

type RoomPageProps = {
  params: Promise<{ locationId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
};

const FLOOR_NAMES: Record<string, string> = {
  ENTRANCE: "The Outer Gate",
  BASEMENT: "The Chamber of Souls",
  FIRST: "The First Floor",
  SECOND: "The Second Floor",
  THIRD: "The Third Floor",
};

const ROOM_DESCRIPTIONS: Record<string, string> = {
  BASEMENT_PREFERENCE_ROOM: "A private settings chamber for movement, transitions, audio and accessibility preferences. Changes here affect only your member experience.",
  FIRST_GRAND_HALL: "A vast reception hall beneath towering Gothic arches. The public heart of the castle and the point from which its inner routes unfold.",
  FIRST_GUEST_HALL: "A reception chamber for visitors, orientation and public information.",
  FIRST_ROYAL_REGISTRY: "The public register of recognized members, titles and the order of the domain.",
  FIRST_ORACLE_WALKWAY: "A quiet corridor leading to the Oracle chambers. No quests, tribute or expedition systems exist here.",
  FIRST_ENVOY_WALKWAY: "A diplomatic passage connecting the castle's community and social chambers.",
  FIRST_COMMUNITY_HALL: "A shared hall for member discussion, announcements and community gatherings.",
  SECOND_GALLERY_CONCOURSE: "A long gallery passage from which the ten permanent exhibition corridors can be entered.",
  SECOND_GALLERY_HALL_OF_FAME: "The highest gallery of distinction, appointed with gold, ivory, dark wood, statues and commemorative plaques.",
  THIRD_IMPERIAL_SANCTUM: "The sovereign heart of the domain. Its doors answer only to the Emperor's authority.",
  THIRD_IMPERIAL_CHAMBER: "The private imperial chamber, protected by sovereign access rules.",
  THIRD_EMPRESS_CHAMBER: "The Empress's appointed private chamber. Its title grants chamber access, not sovereign authority.",
};

export default async function CastleRoomPage({ params, searchParams }: RoomPageProps) {
  if (!hasSupabasePublicConfig()) redirect("/realm");

  const [{ locationId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) redirect("/realm");

  const member = await loadMemberContext(supabase, claims.sub);
  if (!member || !member.accountActive) redirect("/castle");

  const accessible = await canEnterLocation(supabase, member, locationId);
  if (!accessible) notFound();

  const isMemberChamber = locationId.startsWith("MEMBER_CHAMBER:");
  const ownerId = isMemberChamber
    ? locationId.slice("MEMBER_CHAMBER:".length)
    : undefined;
  const location = isMemberChamber
    ? ownerId
      ? createMemberChamberLocation(ownerId)
      : undefined
    : getWorldLocation(locationId);

  if (!location) notFound();

  const dynamicChamberId = isMemberChamber
    ? locationId
    : `MEMBER_CHAMBER:${member.memberId}`;

  const galleryCorridor = getGalleryCorridor(locationId);

  const description =
    ROOM_DESCRIPTIONS[location.id] ??
    (isMemberChamber
      ? ownerId === member.memberId
        ? "Your private chamber. Personal records and saved content remain scoped to your own member identity."
        : "A resident's chamber. Only content explicitly shared with your identity may be revealed."
      : "This room is registered within the castle's canonical world. Its feature contents are being connected to the shared domain services.");

  const adjacent = getAdjacentConnections(locationId, dynamicChamberId);
  const adjacentResults = await Promise.all(
    adjacent.map(async (connection) => {
      const nextId =
        connection.from === locationId ? connection.to : connection.from;
      return {
        connection,
        nextId,
        accessible: await canEnterLocation(supabase, member, nextId),
      };
    }),
  );

  const accessibleDestinations = adjacentResults
    .filter((item) => item.accessible)
    .map(({ nextId }) =>
      getWorldLocation(nextId)?.name ??
      (nextId.startsWith("MEMBER_CHAMBER:") ? "Personal Chamber" : nextId),
    );

  return (
    <main className={`room-page ${member.colorContrast === "HIGH" ? "contrast-high" : ""} text-scale-${member.textScale.toLowerCase()}`}>
      <header className="castle-topbar room-topbar">
        <Link className="castle-wordmark" href="/castle">NETHERWORLD DOMAIN</Link>
        <div className="castle-member-strip">
          <span>{member.titleDisplay}</span>
          <span className="castle-strip-divider" />
          <strong>{member.displayName}</strong>
        </div>
        <form action={signOutAction}>
          <button className="castle-signout" type="submit">Release Signet</button>
        </form>
      </header>

      <RoomSceneCanvas
        roomName={location.name}
        floor={location.floor}
        description={description}
        navigationMode={member.navigationMode}
        reducedMotion={member.reducedMotion}
        lightingProfile={member.lightingProfile}
        galleryPrimaryAccent={galleryCorridor?.primaryAccent}
        gallerySecondaryAccent={galleryCorridor?.secondaryAccent}
        isHallOfFame={galleryCorridor?.prestige === "HIGHEST"}
        weatherProfile={member.weatherProfile}
        timeOfDay={member.timeOfDay}
        fogDensity={member.fogDensity}
      />

      <ResidentGuidePanel
        supabase={supabase}
        locationId={locationId}
        memberTitle={member.titleDisplay}
        accessibleDestinations={accessibleDestinations}
      />

      {locationId === "THIRD_IMPERIAL_SANCTUM" ||
      locationId === "THIRD_IMPERIAL_CHAMBER" ||
      locationId === "THIRD_EMPRESS_CHAMBER" ||
      locationId === "THIRD_IMPERIAL_COUNCIL" ? (
        <ImperialChamberPanel
          supabase={supabase}
          memberTitle={member.titleDisplay}
          sovereign={member.sovereign}
          locationId={locationId}
        />
      ) : null}

      {locationId === "THIRD_REALM_CONTROL" || locationId === "THIRD_REALM_CONTROL_CONSOLE" ? (
        <RealmControlPanel
          supabase={supabase}
          sovereign={member.sovereign}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_CHAMBER_OFFICE" ? (
        <ChamberOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_SYSTEM_ATELIER" ? (
        <SystemAtelierPanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_SECURITY_OFFICE" ? (
        <SecurityOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_USER_REGISTRY" ? (
        <UserRegistryOfficePanel supabase={supabase} />
      ) : null}

      {locationId === "THIRD_STATISTICS_OFFICE" ? (
        <StatisticsOfficePanel supabase={supabase} />
      ) : null}

      {locationId === "THIRD_GALLERY_OFFICE" ? (
        <GalleryOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_ORACLE_OFFICE" ? (
        <OracleOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_COMMUNITY_OFFICE" ? (
        <CommunityOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_NOBILITY_OFFICE" && member.sovereign ? (
        <NobilityOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_BROADCAST_OFFICE" ? (
        <BroadcastOfficePanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "THIRD_DECREES" ? (
        <DecreeChamberPanel
          supabase={supabase}
          sovereign={member.sovereign}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_SECURITY_CHAMBER" ? (
        <SecurityChamberPanel
          supabase={supabase}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_PERSONAL_ARCHIVE" ? (
        <PersonalArchivePanel supabase={supabase} memberId={member.memberId} />
      ) : null}

      {locationId === "BASEMENT_CONNECTION_CHAMBER" ? (
        <ConnectionChamberPanel
          supabase={supabase}
          memberId={member.memberId}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_COLLECTION_CHAMBER" ? (
        <PersonalCollectionsPanel
          supabase={supabase}
          memberId={member.memberId}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_CHRONICLE_ROOM" ? (
        <PersonalChroniclePanel
          supabase={supabase}
          memberId={member.memberId}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_CHAMBER_OF_SOULS" ? (
        <ProfileChamberPanel
          supabase={supabase}
          memberId={member.memberId}
          titleDisplay={member.titleDisplay}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "BASEMENT_PREFERENCE_ROOM" ? (
        <PreferencesPanel
          navigationMode={member.navigationMode}
          transitionMode={member.transitionMode}
          reducedMotion={member.reducedMotion}
          ambientAudioEnabled={member.ambientAudioEnabled}
          masterVolume={member.masterVolume}
          colorContrast={member.colorContrast}
          textScale={member.textScale}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "FIRST_ORACLE_CHAMBER" || locationId === "FIRST_ORACLE_ARCHIVE" ? (
        <OracleChamberPanel
          supabase={supabase}
          memberId={member.memberId}
          locationId={locationId}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId === "FIRST_ROYAL_REGISTRY" ? (
        <RoyalRegistryPanel supabase={supabase} />
      ) : null}

      {locationId === "FIRST_ANNOUNCEMENT_HALL" ? (
        <AnnouncementHallPanel supabase={supabase} />
      ) : null}

      {locationId === "FIRST_COMMUNITY_HALL" || locationId === "FIRST_ENVOY_NOTICE_ROOM" ? (
        <CommunityHallPanel
          supabase={supabase}
          memberId={member.memberId}
          locationId={locationId}
          message={query.message}
          error={query.error}
        />
      ) : null}

      {locationId.startsWith("SECOND_GALLERY_") ? (
        <GalleryCorridorPanel supabase={supabase} locationId={locationId} />
      ) : null}

      <section className="room-navigation">
        <div className="castle-section-heading">
          <div>
            <p className="eyebrow">REGISTERED DOORWAYS</p>
            <h2>Adjacent Chambers</h2>
          </div>
          <Link className="text-link" href="/castle">Open Castle Directory</Link>
        </div>
        <div className="doorway-list">
          {adjacentResults.map(({ connection, nextId, accessible: canEnter }) => {
            const nextLocation = getWorldLocation(nextId);
            const nextName = nextLocation?.name ?? "Personal Chamber";
            return canEnter ? (
              <DoorwayLink
                className="doorway-link"
                key={connection.id}
                href={`/castle/locations/${encodeURIComponent(nextId)}`}
                transitionMode={member.transitionMode}
                reducedMotion={member.reducedMotion}
              >
                <span className="doorway-type">{connection.movement}</span>
                <strong>{nextName}</strong>
                <span className="doorway-state">OPEN TO YOU ↗</span>
              </DoorwayLink>
            ) : (
              <div className="doorway-link doorway-locked" key={connection.id}>
                <span className="doorway-type">{connection.movement}</span>
                <strong>{nextName}</strong>
                <span className="doorway-state">SEALED</span>
              </div>
            );
          })}
        </div>
        <p className="room-navigation-note">
          Doorway links and directory quick travel resolve to the same canonical destinations.
          A sealed doorway cannot be bypassed by a direct URL.
        </p>
      </section>

      <footer className="castle-footer">
        <span>LOCATION {location.id}</span>
        <span>SERVER-SIDE ACCESS VERIFIED</span>
      </footer>
    </main>
  );
}
