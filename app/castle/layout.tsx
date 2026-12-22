import type { ReactNode } from "react";
import { AmbientAudioDock } from "@/components/world/AmbientAudioDock";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { loadMemberContext } from "@/lib/world/server-access";

export default async function CastleLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!hasSupabasePublicConfig()) return children;

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) return children;

  const member = await loadMemberContext(supabase, memberId);
  if (!member?.accountActive) return children;

  return (
    <>
      {children}
      <AmbientAudioDock
        enabled={member.ambientAudioEnabled && member.globalAudioEnabled}
        initialVolume={member.masterVolume}
        initialLevels={member.ambienceLevels}
      />
    </>
  );
}
