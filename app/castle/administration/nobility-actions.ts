"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function grantMemberTitleAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const memberId = read(formData, "memberId");
  const titleParts = read(formData, "titleOption").split("|");
  const reason = read(formData, "reason").slice(0, 500);

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(memberId) ||
    titleParts.length !== 3
  ) redirect("/castle/locations/THIRD_NOBILITY_OFFICE?error=invalid-appointment");

  const [rankCode, titleCode, titleGender] = titleParts;
  const { error } = await supabase.rpc("grant_member_title", {
    p_member_id: memberId,
    p_rank_code: rankCode,
    p_title_code: titleCode,
    p_title_gender: titleGender,
    p_reason: reason || null,
  });

  if (error) redirect("/castle/locations/THIRD_NOBILITY_OFFICE?error=appointment-denied");
  redirect("/castle/locations/THIRD_NOBILITY_OFFICE?message=title-appointed");
}

export async function configureRankCapacityAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const rankCode = read(formData, "rankCode");
  const titleGender = read(formData, "titleGender");
  const capacityMode = read(formData, "capacityMode");
  const enabled = read(formData, "enabled") === "on";
  const rawCapacity = read(formData, "capacity");
  const capacity = capacityMode === "LIMITED" ? Number(rawCapacity) : null;

  if (
    !rankCode ||
    !["male", "female", "neutral"].includes(titleGender) ||
    !["LIMITED", "UNLIMITED", "UNCONFIGURED"].includes(capacityMode) ||
    (capacityMode === "LIMITED" && (!Number.isInteger(capacity) || capacity! < 0))
  ) redirect("/castle/locations/THIRD_NOBILITY_OFFICE?error=invalid-capacity");

  const { error } = await supabase.rpc("configure_rank_capacity", {
    p_rank_code: rankCode,
    p_title_gender: titleGender,
    p_capacity_mode: capacityMode,
    p_capacity: capacity,
    p_enabled: enabled,
  });

  if (error) redirect("/castle/locations/THIRD_NOBILITY_OFFICE?error=capacity-update-denied");
  redirect("/castle/locations/THIRD_NOBILITY_OFFICE?message=capacity-updated");
}
