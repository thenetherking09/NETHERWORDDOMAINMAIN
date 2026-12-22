import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AmbientAudioDock } from "@/components/world/AmbientAudioDock";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { OGPortalGrid } from "@/components/workspace/OGPortalGrid";
import { requireActiveMember } from "@/lib/workspace/member";
import { loadMemberContext } from "@/lib/world/server-access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The Imperial Domain | Netherworld Castle" };

export default async function WorkspacePage() {
  const { supabase, memberId, profile } = await requireActiveMember();
  const member = await loadMemberContext(supabase, memberId);
  if (!member) redirect("/realm?error=account-restricted");
  const displayName = profile.display_name ?? profile.signet ?? "Member";

  return (
    <main className="workspace-page member-area-page og-workspace-page">
      <WorkspaceNavigation displayName={displayName} active="landing" />
      <OGPortalGrid displayName={displayName} />
      <AmbientAudioDock
        enabled={member.ambientAudioEnabled && member.globalAudioEnabled}
        initialVolume={member.masterVolume}
        initialLevels={member.ambienceLevels}
      />
    </main>
  );
}
