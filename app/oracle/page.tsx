import type { Metadata } from "next";
import { OracleChamberPanel } from "@/components/world/OracleChamberPanel";
import { MemberAtmosphereDock } from "@/components/world/MemberAtmosphereDock";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Oracle Chamber | Netherworld Castle" };

type PageProps = { searchParams: Promise<{ message?: string; error?: string }> };

export default async function OraclePage({ searchParams }: PageProps) {
  const [{ supabase, memberId, profile }, query] = await Promise.all([
    requireActiveMember(),
    searchParams,
  ]);

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="oracle" />
      <section className="member-page-intro">
        <p className="eyebrow">FIRST FLOOR · ORACLE WALKWAY</p>
        <h1>The Oracle.</h1>
        <p>A quiet chamber for reflection, stories and entries preserved to your account.</p>
        <div className="oracle-generator-portals" aria-label="External creative generators">
          <span>EXTERNAL CREATIVE PORTALS</span>
          <a href="https://perchance.org/netherking-text-api-" target="_blank" rel="noopener noreferrer">OPEN TEXT GENERATOR ↗</a>
          <a href="https://perchance.org/netherking-image-api-" target="_blank" rel="noopener noreferrer">OPEN IMAGE GENERATOR ↗</a>
        </div>
      </section>
      <div className="member-page-content">
        <OracleChamberPanel
          supabase={supabase}
          memberId={memberId}
          locationId="FIRST_ORACLE_CHAMBER"
          message={query.message}
          error={query.error}
        />
      </div>
      <MemberAtmosphereDock supabase={supabase} memberId={memberId} />
    </main>
  );
}
