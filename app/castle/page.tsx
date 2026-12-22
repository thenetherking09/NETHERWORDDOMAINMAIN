import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MemberAtmosphereDock } from "@/components/world/MemberAtmosphereDock";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";
import { canEnterStaticLocation, loadMemberContext } from "@/lib/world/server-access";
import { WORLD_LOCATIONS } from "@/lib/world/locations";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Castle Directory | Netherworld Castle" };

const FLOORS = [
  { code: "BASEMENT", title: "The Basement", subtitle: "Chamber of Souls · Personal records and settings" },
  { code: "FIRST", title: "The First Floor", subtitle: "Grand Hall · Oracle Walkway · Envoy Walkway · Community Hall" },
  { code: "SECOND", title: "The Second Floor", subtitle: "Gallery Wing · Upper Nobility" },
  { code: "THIRD", title: "The Third Floor", subtitle: "Imperial Sanctum · Restricted Administration" },
] as const;

export default async function CastleDirectoryPage() {
  const { supabase, memberId, profile } = await requireActiveMember();
  const member = await loadMemberContext(supabase, memberId);
  if (!member) redirect("/realm?error=account-restricted");

  const available = WORLD_LOCATIONS.filter((location) => canEnterStaticLocation(member, location.id));

  return (
    <main className="workspace-page member-area-page castle-directory-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="castle" />
      <section className="member-page-intro">
        <p className="eyebrow">NETHERWORLD CASTLE · REGISTERED PASSAGES</p>
        <h1>The Castle Directory.</h1>
        <p>Choose a registered room or corridor. Every destination verifies its own access rules when entered.</p>
      </section>
      <div className="castle-floor-list">
        {FLOORS.map((floor, index) => {
          const locations = available.filter((location) => location.floor === floor.code);
          if (!locations.length) return null;
          return (
            <section className="castle-floor-card" key={floor.code}>
              <header>
                <div>
                  <span className="castle-floor-number">{index === 0 ? "BELOW THE HALLS" : `FLOOR 0${index}`}</span>
                  <h2>{floor.title}</h2>
                  <p>{floor.subtitle}</p>
                </div>
                <span className="castle-floor-count">{locations.length} PASSAGES</span>
              </header>
              <div className="castle-location-grid">
                {locations.map((location) => (
                  <Link href={`/castle/locations/${location.id}`} className="castle-location-link" key={location.id}>
                    <span>{location.kind.toUpperCase()}</span>
                    <strong>{location.name}</strong>
                    <small>ENTER PASSAGE ↗</small>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <MemberAtmosphereDock supabase={supabase} memberId={memberId} />
    </main>
  );
}
