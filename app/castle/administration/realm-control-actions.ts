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

export async function setRankChallengeModeAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const mode = read(formData, "mode");
  if (!["OFF", "EMPEROR_ONLY", "APPROVAL_REQUIRED", "AUTOMATIC"].includes(mode)) {
    redirect("/castle/locations/THIRD_REALM_CONTROL?error=invalid-rank-mode");
  }

  const { error } = await supabase.rpc("set_rank_challenge_mode", { p_mode: mode });
  if (error) redirect("/castle/locations/THIRD_REALM_CONTROL?error=rank-mode-denied");
  redirect("/castle/locations/THIRD_REALM_CONTROL?message=rank-mode-saved");
}

export async function setMemberPermissionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const memberId = read(formData, "memberId");
  const permissionCode = read(formData, "permissionCode");
  const granted = read(formData, "granted") === "true";
  const reason = read(formData, "reason").slice(0, 500);
  const expiresRaw = read(formData, "expiresAt");
  const expiresDate = expiresRaw ? new Date(expiresRaw) : null;

  if (
    !validUuid(memberId) ||
    !/^ADMIN_[A-Z_]+$/.test(permissionCode) ||
    (expiresDate && (!Number.isFinite(expiresDate.getTime()) || expiresDate.getTime() <= Date.now()))
  ) redirect("/castle/locations/THIRD_REALM_CONTROL?error=invalid-permission");

  const { error } = await supabase.rpc("set_member_permission", {
    p_member_id: memberId,
    p_permission_code: permissionCode,
    p_granted: granted,
    p_reason: reason || null,
    p_expires_at: expiresDate?.toISOString() ?? null,
  });

  if (error) redirect("/castle/locations/THIRD_REALM_CONTROL?error=permission-change-denied");
  redirect("/castle/locations/THIRD_REALM_CONTROL?message=permission-change-saved");
}
