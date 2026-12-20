"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function createSavedCollectionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const ownerId = claimsData?.claims?.sub;
  if (!ownerId) redirect("/realm");

  const name = read(formData, "name");
  const description = read(formData, "description");
  const visibilityState = read(formData, "visibilityState");
  if (
    name.length < 1 ||
    name.length > 100 ||
    description.length > 1000 ||
    !["PRIVATE", "PUBLIC"].includes(visibilityState)
  ) {
    redirect("/castle/locations/BASEMENT_COLLECTION_CHAMBER?error=invalid-collection");
  }

  const { error } = await supabase.from("saved_collections").insert({
    owner_id: ownerId,
    name,
    description: description || null,
    visibility_state: visibilityState,
  });

  if (error) redirect("/castle/locations/BASEMENT_COLLECTION_CHAMBER?error=collection-save-failed");
  redirect("/castle/locations/BASEMENT_COLLECTION_CHAMBER?message=collection-created");
}

export async function saveChronicleEntryAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const ownerId = claimsData?.claims?.sub;
  if (!ownerId) redirect("/realm");

  const title = read(formData, "title");
  const details = read(formData, "details");
  if (title.length < 1 || title.length > 180 || details.length > 5000) {
    redirect("/castle/locations/BASEMENT_CHRONICLE_ROOM?error=invalid-chronicle");
  }

  const { error } = await supabase.from("member_chronicles").insert({
    owner_id: ownerId,
    event_code: "PERSONAL_NOTE",
    title,
    details: { text: details },
  });

  if (error) redirect("/castle/locations/BASEMENT_CHRONICLE_ROOM?error=chronicle-save-failed");
  redirect("/castle/locations/BASEMENT_CHRONICLE_ROOM?message=chronicle-saved");
}
