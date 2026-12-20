"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function updateChamberConfigurationAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const chamberId = read(formData, "chamberId");
  const status = read(formData, "status");
  const visibilityState = read(formData, "visibilityState");
  const accessPolicy = read(formData, "accessPolicy");
  const rankRequirement = read(formData, "rankRequirement");

  if (
    !validUuid(chamberId) ||
    !["ACTIVE", "LOCKED", "ARCHIVED"].includes(status) ||
    !["PUBLIC", "DISCOVERABLE_LOCKED"].includes(visibilityState) ||
    !["PUBLIC", "OWNER_ONLY", "OWNER_AND_EXPLICIT", "INVITATION", "CONFIGURED_RANK"].includes(accessPolicy) ||
    (accessPolicy === "CONFIGURED_RANK" && !rankRequirement)
  ) redirect("/castle/locations/THIRD_CHAMBER_OFFICE?error=invalid-chamber-config");

  const { data, error } = await supabase
    .from("member_chambers")
    .update({
      status,
      visibility_state: visibilityState,
      access_policy: accessPolicy,
      rank_requirement: accessPolicy === "CONFIGURED_RANK" ? rankRequirement : null,
    })
    .eq("id", chamberId)
    .select("id")
    .maybeSingle();

  if (error || !data) redirect("/castle/locations/THIRD_CHAMBER_OFFICE?error=chamber-config-denied");
  redirect("/castle/locations/THIRD_CHAMBER_OFFICE?message=chamber-config-saved");
}

export async function updateAtmosphereSettingsAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const lightingProfile = read(formData, "lightingProfile");
  const weatherProfile = read(formData, "weatherProfile");
  const timeOfDay = read(formData, "timeOfDay");
  const fogDensity = Number(read(formData, "fogDensity"));
  const globalAudioEnabled = read(formData, "globalAudioEnabled") === "on";

  if (
    !["MOONLIT", "TORCHLIT", "CANDLELIT", "IMPERIAL", "CUSTOM"].includes(lightingProfile) ||
    !["CLEAR", "MIST", "FOG", "RAIN"].includes(weatherProfile) ||
    !["DAWN", "DAY", "DUSK", "NIGHT"].includes(timeOfDay) ||
    !Number.isFinite(fogDensity) || fogDensity < 0 || fogDensity > 1
  ) redirect("/castle/locations/THIRD_SYSTEM_ATELIER?error=invalid-atmosphere");

  const { data, error } = await supabase
    .from("atmosphere_settings")
    .update({
      lighting_profile: lightingProfile,
      weather_profile: weatherProfile,
      time_of_day: timeOfDay,
      fog_density: fogDensity,
      global_audio_enabled: globalAudioEnabled,
    })
    .eq("singleton", true)
    .select("singleton")
    .maybeSingle();

  if (error || !data) redirect("/castle/locations/THIRD_SYSTEM_ATELIER?error=atmosphere-save-denied");
  redirect("/castle/locations/THIRD_SYSTEM_ATELIER?message=atmosphere-saved");
}

export async function createModerationRecordAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const moderatorId = claimsData?.claims?.sub;
  if (!moderatorId) redirect("/realm");

  const targetMemberId = read(formData, "targetMemberId");
  const actionCode = read(formData, "actionCode");
  const reason = read(formData, "reason");
  const expiresRaw = read(formData, "expiresAt");

  if (
    !validUuid(targetMemberId) ||
    !["WARNING", "MUTE", "SUSPEND", "BAN", "UNBAN", "CONTENT_REVIEW", "CONTENT_REMOVAL"].includes(actionCode) ||
    reason.length < 1 || reason.length > 2000
  ) redirect("/castle/locations/THIRD_SECURITY_OFFICE?error=invalid-moderation");

  const expiresDate = expiresRaw ? new Date(expiresRaw) : null;
  if (expiresDate && (!Number.isFinite(expiresDate.getTime()) || expiresDate.getTime() <= Date.now())) {
    redirect("/castle/locations/THIRD_SECURITY_OFFICE?error=invalid-moderation");
  }
  const expiresAt = expiresDate?.toISOString() ?? null;

  const { error } = await supabase.from("moderation_records").insert({
    target_member_id: targetMemberId,
    moderator_id: moderatorId,
    action_code: actionCode,
    reason,
    status: "ACTIVE",
    expires_at: expiresAt,
  });

  if (error) redirect("/castle/locations/THIRD_SECURITY_OFFICE?error=moderation-save-denied");
  redirect("/castle/locations/THIRD_SECURITY_OFFICE?message=moderation-recorded");
}


export async function updateMemberAccountStatusAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const memberId = read(formData, "memberId");
  const accountStatus = read(formData, "accountStatus");
  const reason = read(formData, "reason").slice(0, 500);

  if (
    !validUuid(memberId) ||
    !["ACTIVE", "SUSPENDED", "BANNED"].includes(accountStatus)
  ) redirect("/castle/locations/THIRD_USER_REGISTRY?error=invalid-account-status");

  const { error } = await supabase.rpc("set_member_account_status", {
    p_member_id: memberId,
    p_account_status: accountStatus,
    p_reason: reason || null,
  });

  if (error) redirect("/castle/locations/THIRD_USER_REGISTRY?error=account-status-denied");
  redirect("/castle/locations/THIRD_USER_REGISTRY?message=account-status-updated");
}
