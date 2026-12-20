"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateOracleConfigurationAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const enabled = read(formData, "enabled") === "true";
  const { data, error } = await supabase
    .from("oracle_configuration")
    .update({ enabled })
    .eq("singleton", true)
    .select("singleton")
    .maybeSingle();

  if (error || !data) redirect("/castle/locations/THIRD_ORACLE_OFFICE?error=oracle-config-denied");
  redirect("/castle/locations/THIRD_ORACLE_OFFICE?message=oracle-config-saved");
}

export async function updateCommunitySpaceAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const spaceId = read(formData, "spaceId");
  const status = read(formData, "status");
  const visibilityState = read(formData, "visibilityState");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(spaceId) ||
    !["ACTIVE", "LOCKED", "ARCHIVED"].includes(status) ||
    !["PUBLIC", "INVITATION", "RESTRICTED"].includes(visibilityState)
  ) redirect("/castle/locations/THIRD_COMMUNITY_OFFICE?error=invalid-community-config");

  const { data, error } = await supabase
    .from("community_spaces")
    .update({ status, visibility_state: visibilityState })
    .eq("id", spaceId)
    .select("id")
    .maybeSingle();

  if (error || !data) redirect("/castle/locations/THIRD_COMMUNITY_OFFICE?error=community-config-denied");
  redirect("/castle/locations/THIRD_COMMUNITY_OFFICE?message=community-config-saved");
}
