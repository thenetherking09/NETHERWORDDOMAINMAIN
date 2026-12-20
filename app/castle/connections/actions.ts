"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

const RELATIONSHIPS = ["FAMILY", "PARTNER", "HOUSEHOLD", "OTHER"] as const;

export async function requestConnectionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const requesterId = claimsData?.claims?.sub;
  if (!requesterId) redirect("/realm");

  const targetMemberId = read(formData, "targetMemberId");
  const relationshipType = read(formData, "relationshipType");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetMemberId) ||
    targetMemberId === requesterId ||
    !RELATIONSHIPS.includes(relationshipType as (typeof RELATIONSHIPS)[number])
  ) {
    redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?error=invalid-connection");
  }

  const { error } = await supabase.from("family_connections").insert({
    requester_id: requesterId,
    target_member_id: targetMemberId,
    relationship_type: relationshipType,
    status: "PENDING",
  });

  if (error) redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?error=connection-request-failed");
  redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?message=connection-requested");
}

export async function respondToConnectionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");

  const connectionId = read(formData, "connectionId");
  const decision = read(formData, "decision");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(connectionId) ||
    !["ACCEPTED", "DECLINED"].includes(decision)
  ) {
    redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?error=invalid-response");
  }

  const { data, error } = await supabase
    .from("family_connections")
    .update({ status: decision })
    .eq("id", connectionId)
    .eq("target_member_id", memberId)
    .eq("status", "PENDING")
    .select("id")
    .maybeSingle();

  if (error || !data) redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?error=response-failed");
  redirect("/castle/locations/BASEMENT_CONNECTION_CHAMBER?message=connection-updated");
}
