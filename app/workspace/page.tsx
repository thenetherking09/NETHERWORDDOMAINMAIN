import type { Metadata } from "next";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { OGPortalGrid } from "@/components/workspace/OGPortalGrid";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The Imperial Domain | Netherworld Castle" };

export default async function WorkspacePage() {
  const { profile } = await requireActiveMember();
  const displayName = profile.display_name ?? profile.signet ?? "Member";

  return (
    <main className="workspace-page member-area-page og-workspace-page">
      <WorkspaceNavigation displayName={displayName} active="landing" />
      <OGPortalGrid displayName={displayName} />
    </main>
  );
}
