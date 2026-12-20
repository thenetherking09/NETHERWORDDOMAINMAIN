"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateProfileAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");

  const displayName = read(formData, "displayName");
  const signet = read(formData, "signet");
  const bio = read(formData, "bio");
  const visibilityState = read(formData, "visibilityState");

  if (
    displayName.length < 1 ||
    displayName.length > 60 ||
    (signet.length > 0 && signet.length < 2) ||
    signet.length > 80 ||
    bio.length > 1200 ||
    !["PRIVATE", "PUBLIC"].includes(visibilityState)
  ) {
    redirect("/castle/locations/BASEMENT_CHAMBER_OF_SOULS?error=invalid-profile");
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      signet: signet || null,
      bio: bio || null,
      visibility_state: visibilityState,
    })
    .eq("id", memberId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    redirect("/castle/locations/BASEMENT_CHAMBER_OF_SOULS?error=profile-save-failed");
  }

  redirect("/castle/locations/BASEMENT_CHAMBER_OF_SOULS?message=profile-saved");
}
