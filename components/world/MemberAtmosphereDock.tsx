import type { SupabaseClient } from "@supabase/supabase-js";
import { AmbientAudioDock } from "@/components/world/AmbientAudioDock";
import { loadMemberContext } from "@/lib/world/server-access";

export async function MemberAtmosphereDock({
  supabase,
  memberId,
}: {
  supabase: SupabaseClient;
  memberId: string;
}) {
  const member = await loadMemberContext(supabase, memberId);
  if (!member) return null;

  return (
    <AmbientAudioDock
      enabled={member.ambientAudioEnabled && member.globalAudioEnabled}
      initialVolume={member.masterVolume}
      initialLevels={member.ambienceLevels}
    />
  );
}
