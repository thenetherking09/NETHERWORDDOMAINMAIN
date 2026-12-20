import type { SupabaseClient } from "@supabase/supabase-js";
import { ResidentConversation } from "@/components/world/ResidentConversation";

export async function ResidentGuidePanel({
  supabase,
  locationId,
  memberTitle,
  accessibleDestinations,
}: {
  supabase: SupabaseClient;
  locationId: string;
  memberTitle: string;
  accessibleDestinations: string[];
}) {
  const { data: residents, error } = await supabase
    .from("npc_definitions")
    .select("id, npc_code, display_name, role_code, appearance")
    .eq("location_id", locationId)
    .eq("active", true)
    .order("display_name", { ascending: true });

  if (error || !residents?.length) return null;

  const { data: dialogues } = await supabase
    .from("npc_dialogue")
    .select("id, npc_id, trigger_code, dialogue_text, required_access_class, display_order")
    .in("npc_id", residents.map((resident) => resident.id))
    .eq("active", true)
    .order("display_order", { ascending: true });

  return (
    <ResidentConversation
      residents={residents}
      dialogues={dialogues ?? []}
      memberTitle={memberTitle}
      accessibleDestinations={accessibleDestinations}
    />
  );
}
