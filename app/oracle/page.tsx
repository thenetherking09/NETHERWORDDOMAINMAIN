import type { Metadata } from "next";
import { OracleChamberPanel } from "@/components/world/OracleChamberPanel";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Oracle | Netherworld Domain" };

type PageProps = { searchParams: Promise<{ message?: string; error?: string }> };

export default async function OraclePage({ searchParams }: PageProps) {
  const [{ supabase, memberId, profile }, query] = await Promise.all([
    requireActiveMember(),
    searchParams,
  ]);

  return (
    <main className="workspace-page member-area-page member-oracle-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="oracle" />
      <section className="member-page-intro">
        <p className="eyebrow">REFLECTIONS AND STORIES</p>
        <h1>The Oracle.</h1>
        <p>A private space for reflection, stories and entries preserved to your account.</p>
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
    </main>
  );
}
