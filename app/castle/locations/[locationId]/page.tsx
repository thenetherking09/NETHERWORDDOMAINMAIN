import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AnnouncementHallPanel } from "@/components/world/AnnouncementHallPanel";
import { BroadcastOfficePanel } from "@/components/world/BroadcastOfficePanel";
import { ChamberOfficePanel } from "@/components/world/ChamberOfficePanel";
import { CommunityOfficePanel } from "@/components/world/CommunityOfficePanel";
import { GalleryOfficePanel } from "@/components/world/GalleryOfficePanel";
import { NobilityOfficePanel } from "@/components/world/NobilityOfficePanel";
import { OracleOfficePanel } from "@/components/world/OracleOfficePanel";
import { RealmControlPanel } from "@/components/world/RealmControlPanel";
import { SecurityOfficePanel } from "@/components/world/SecurityOfficePanel";
import { StatisticsOfficePanel } from "@/components/world/StatisticsOfficePanel";
import { SystemAtelierPanel } from "@/components/world/SystemAtelierPanel";
import { UserRegistryOfficePanel } from "@/components/world/UserRegistryOfficePanel";
import { AmbientAudioDock } from "@/components/world/AmbientAudioDock";
import { CommunityHallPanel } from "@/components/world/CommunityHallPanel";
import { DecreeChamberPanel } from "@/components/world/DecreeChamberPanel";
import { ImperialChamberPanel } from "@/components/world/ImperialChamberPanel";
import { OracleChamberPanel } from "@/components/world/OracleChamberPanel";
import { PersonalArchivePanel } from "@/components/world/PersonalArchivePanel";
import { PersonalChroniclePanel } from "@/components/world/PersonalChroniclePanel";
import { PersonalCollectionsPanel } from "@/components/world/PersonalCollectionsPanel";
import { PreferencesPanel } from "@/components/world/PreferencesPanel";
import { ProfileChamberPanel } from "@/components/world/ProfileChamberPanel";
import { RoyalRegistryPanel } from "@/components/world/RoyalRegistryPanel";
import { SecurityChamberPanel } from "@/components/world/SecurityChamberPanel";
import { ResidentGuidePanel } from "@/components/world/ResidentGuidePanel";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";
import { canEnterLocation, canEnterStaticLocation, loadMemberContext } from "@/lib/world/server-access";
import { getWorldLocation, WORLD_LOCATIONS } from "@/lib/world/locations";

type PageProps = {
  params: Promise<{ locationId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
};

const GALLERY_ROUTES: Record<string, string> = {
  SECOND_GALLERY_OTM: "/gallery/otm",
  SECOND_GALLERY_OTN: "/gallery/otn",
  SECOND_GALLERY_CLEAVE: "/gallery/cleave",
  SECOND_GALLERY_TAPE: "/gallery/tape",
  SECOND_GALLERY_STUFF: "/gallery/stuff",
  SECOND_GALLERY_MIX: "/gallery/mix",
  SECOND_GALLERY_HANDGAG: "/gallery/handgag",
  SECOND_GALLERY_BLINDFOLD: "/gallery/blindfold",
  SECOND_GALLERY_OTHER: "/gallery/other",
  SECOND_GALLERY_HALL_OF_FAME: "/gallery/hall-of-fame",
};

export default async function CastleLocationPage({ params, searchParams }: PageProps) {
  const [{ locationId }, query] = await Promise.all([params, searchParams]);

  if (locationId === "BASEMENT_CONNECTION_CHAMBER") redirect("/contacts");
  const galleryRoute = GALLERY_ROUTES[locationId];
  if (galleryRoute) redirect(galleryRoute);

  const isPersonalChamber = locationId.startsWith("MEMBER_CHAMBER:");
  const location = getWorldLocation(locationId);
  if (!location && !isPersonalChamber) notFound();

  const { supabase, memberId } = await requireActiveMember();
  const member = await loadMemberContext(supabase, memberId);
  if (!member) redirect("/realm?error=account-restricted");

  const allowed = await canEnterLocation(supabase, member, locationId);
  const displayName = member.displayName;
  const locationName = isPersonalChamber ? "Personal Chamber" : location?.name ?? "Castle Chamber";
  const active = locationId === "FIRST_COMMUNITY_HALL" || locationId === "FIRST_ENVOY_NOTICE_ROOM"
    ? "community"
    : locationId.includes("ORACLE")
      ? "oracle"
      : locationId === "BASEMENT_CHAMBER_OF_SOULS" || isPersonalChamber
        ? "chamber"
        : locationId === "BASEMENT_PREFERENCE_ROOM"
          ? "preferences"
          : "landing";

  if (!allowed) {
    return (
      <main className="workspace-page member-area-page">
        <WorkspaceNavigation displayName={displayName} active={active} />
        <section className="member-page-intro">
          <p className="eyebrow">CASTLE ACCESS CONTROL</p>
          <h1>Passage Restricted.</h1>
          <p>Your current title, rank, invitation or explicit permissions do not grant access to this chamber.</p>
          <Link className="text-link" href="/workspace">Return to the Grand Hall</Link>
        </section>
      </main>
    );
  }

  const accessibleDestinations = WORLD_LOCATIONS
    .filter((entry) => entry.id !== locationId && canEnterStaticLocation(member, entry.id))
    .map((entry) => entry.name);

  let panel: ReactNode;
  if (locationId === "BASEMENT_CHAMBER_OF_SOULS" || isPersonalChamber) {
    panel = await ProfileChamberPanel({
      supabase,
      memberId,
      titleDisplay: member.titleDisplay,
      message: query.message,
      error: query.error,
    });
  } else if (locationId === "BASEMENT_PERSONAL_ARCHIVE") {
    panel = await PersonalArchivePanel({ supabase, memberId });
  } else if (locationId === "BASEMENT_COLLECTION_CHAMBER") {
    panel = await PersonalCollectionsPanel({ supabase, memberId, message: query.message, error: query.error });
  } else if (locationId === "BASEMENT_CHRONICLE_ROOM") {
    panel = await PersonalChroniclePanel({ supabase, memberId, message: query.message, error: query.error });
  } else if (locationId === "BASEMENT_PREFERENCE_ROOM") {
    panel = (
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
    );
  } else if (locationId === "BASEMENT_SECURITY_CHAMBER") {
    panel = await SecurityChamberPanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "FIRST_COMMUNITY_HALL" || locationId === "FIRST_ENVOY_NOTICE_ROOM") {
    panel = await CommunityHallPanel({
      supabase,
      memberId,
      locationId,
      message: query.message,
      error: query.error,
    });
  } else if (locationId === "FIRST_ORACLE_CHAMBER" || locationId === "FIRST_ORACLE_ARCHIVE") {
    panel = await OracleChamberPanel({
      supabase,
      memberId,
      locationId,
      message: query.message,
      error: query.error,
    });
  } else if (locationId === "FIRST_ANNOUNCEMENT_HALL" || locationId === "FIRST_GUEST_HALL") {
    panel = await AnnouncementHallPanel({ supabase });
  } else if (locationId === "FIRST_ROYAL_REGISTRY") {
    panel = await RoyalRegistryPanel({ supabase });
  } else if (locationId.startsWith("THIRD_IMPERIAL_") || locationId === "THIRD_EMPRESS_CHAMBER") {
    panel = await ImperialChamberPanel({
      supabase,
      memberTitle: member.titleDisplay,
      sovereign: member.sovereign,
      locationId,
    });
  } else if (locationId === "THIRD_DECREES") {
    panel = await DecreeChamberPanel({
      supabase,
      sovereign: member.sovereign,
      message: query.message,
      error: query.error,
    });
  } else if (locationId === "THIRD_REALM_CONTROL" || locationId === "THIRD_REALM_CONTROL_CONSOLE") {
    panel = await RealmControlPanel({ supabase, sovereign: member.sovereign, message: query.message, error: query.error });
  } else if (locationId === "THIRD_USER_REGISTRY") {
    panel = await UserRegistryOfficePanel({ supabase });
  } else if (locationId === "THIRD_NOBILITY_OFFICE" || locationId === "THIRD_NOBILITY_CAPACITY_ROOM" || locationId === "THIRD_NOBILITY_APPOINTMENT_ROOM") {
    panel = await NobilityOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_CHAMBER_OFFICE") {
    panel = await ChamberOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_GALLERY_OFFICE") {
    panel = await GalleryOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_ORACLE_OFFICE") {
    panel = await OracleOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_COMMUNITY_OFFICE") {
    panel = await CommunityOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_BROADCAST_OFFICE") {
    panel = await BroadcastOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_STATISTICS_OFFICE") {
    panel = await StatisticsOfficePanel({ supabase });
  } else if (locationId === "THIRD_SECURITY_OFFICE" || locationId === "THIRD_MODERATION_REVIEW_ROOM" || locationId === "THIRD_AUDIT_ARCHIVE") {
    panel = await SecurityOfficePanel({ supabase, message: query.message, error: query.error });
  } else if (locationId === "THIRD_SYSTEM_ATELIER" || locationId === "THIRD_ATMOSPHERE_CONTROL") {
    panel = await SystemAtelierPanel({ supabase, message: query.message, error: query.error });
  } else {
    const guide = await ResidentGuidePanel({
      supabase,
      locationId,
      memberTitle: member.titleDisplay,
      accessibleDestinations,
    });
    panel = (
      <section className="oracle-panel">
        <p className="eyebrow">{location?.floor ?? "BASEMENT"} · CASTLE LOCATION</p>
        <h2>{locationName}</h2>
        <p>This chamber is part of the castle directory. Its specialized office interface is being connected to the existing permission-aware administration system.</p>
        {guide}
      </section>
    );
  }

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={displayName} active={active} />
      <div className="member-page-backlink">
        <Link className="text-link" href="/workspace">← Return to the Grand Hall</Link>
      </div>
      <section className="member-page-intro">
        <p className="eyebrow">NETHERWORLD CASTLE · {location?.floor ?? "BASEMENT"}</p>
        <h1>{locationName}.</h1>
        <p>Access is checked against your current member identity and the castle&apos;s server-side access rules.</p>
      </section>
      <div className="member-page-content">{panel}</div>
      <AmbientAudioDock
        enabled={member.ambientAudioEnabled && member.globalAudioEnabled}
        initialVolume={member.masterVolume}
        initialLevels={member.ambienceLevels}
      />
    </main>
  );
}
