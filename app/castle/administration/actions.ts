"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function publishAnnouncementAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const actorId = claimsData?.claims?.sub;
  if (!actorId) redirect("/realm");

  const title = read(formData, "title");
  const body = read(formData, "body");
  const audience = read(formData, "audience");
  if (
    title.length < 1 || title.length > 180 ||
    body.length < 1 || body.length > 12000 ||
    !["PUBLIC", "AUTHENTICATED"].includes(audience)
  ) redirect("/castle/locations/THIRD_BROADCAST_OFFICE?error=invalid-announcement");

  const { error } = await supabase.from("announcements").insert({
    title,
    body,
    audience,
    status: "PUBLISHED",
    published_at: new Date().toISOString(),
    created_by: actorId,
  });

  if (error) redirect("/castle/locations/THIRD_BROADCAST_OFFICE?error=announcement-publish-failed");
  redirect("/castle/locations/THIRD_BROADCAST_OFFICE?message=announcement-published");
}

export async function publishImperialDecreeAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const actorId = claimsData?.claims?.sub;
  if (!actorId) redirect("/realm");

  const title = read(formData, "title");
  const body = read(formData, "body");
  if (title.length < 1 || title.length > 180 || body.length < 1 || body.length > 20000) {
    redirect("/castle/locations/THIRD_DECREES?error=invalid-decree");
  }

  const { error } = await supabase.from("imperial_decrees").insert({
    title,
    body,
    action_code: "ANNOUNCEMENT",
    actor_id: actorId,
    status: "PUBLISHED",
    published_at: new Date().toISOString(),
  });

  if (error) redirect("/castle/locations/THIRD_DECREES?error=decree-publish-failed");
  redirect("/castle/locations/THIRD_DECREES?message=decree-published");
}
