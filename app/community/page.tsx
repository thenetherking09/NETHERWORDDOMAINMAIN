import type { Metadata } from "next";
import { CommunityHallPanel } from "@/components/world/CommunityHallPanel";
import { MemberAtmosphereDock } from "@/components/world/MemberAtmosphereDock";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Community Hall | Netherworld Castle" };

type PageProps = { searchParams: Promise<{ message?: string; error?: string }> };

export default async function CommunityPage({ searchParams }: PageProps) {
  const [{ supabase, memberId, profile }, query] = await Promise.all([
    requireActiveMember(),
    searchParams,
  ]);

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="community" />
      <section className="member-page-intro">
        <p className="eyebrow">FIRST FLOOR · COMMUNITY HALL</p>
        <h1>The Community Hall.</h1>
        <p>A place for residents to gather, exchange considered messages and maintain the life of the castle.</p>
      </section>
      <div className="member-page-content">
        <CommunityHallPanel
          supabase={supabase}
          memberId={memberId}
          locationId="FIRST_COMMUNITY_HALL"
          message={query.message}
          error={query.error}
        />
      </div>
      <MemberAtmosphereDock supabase={supabase} memberId={memberId} />
    </main>
  );
}
