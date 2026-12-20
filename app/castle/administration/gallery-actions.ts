"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GALLERY_LOCATION_IDS } from "@/lib/world/locations";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
]);

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function uploadGalleryMediaAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const ownerId = claimsData?.claims?.sub;
  if (!ownerId) redirect("/realm");

  const file = formData.get("file");
  const title = read(formData, "title");
  if (
    !(file instanceof File) ||
    file.size < 1 ||
    file.size > 50 * 1024 * 1024 ||
    !ALLOWED_MIME_TYPES.has(file.type) ||
    title.length > 180
  ) redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=invalid-media");

  const mediaType = file.type.startsWith("image/") ? "IMAGE" : "VIDEO";
  const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 90) || "castle-media";
  const storagePath = ownerId + "/" + crypto.randomUUID() + "-" + safeName;

  const { error: uploadError } = await supabase.storage
    .from("castle-media")
    .upload(storagePath, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=media-upload-failed");
  }

  const { error: recordError } = await supabase.from("media_assets").insert({
    owner_id: ownerId,
    storage_bucket: "castle-media",
    storage_path: storagePath,
    media_type: mediaType,
    title: title || file.name.slice(0, 180),
    visibility_state: "PUBLIC",
    processing_state: "READY",
    metadata: { mime_type: file.type, size_bytes: file.size, original_name: file.name },
  });

  if (recordError) {
    await supabase.storage.from("castle-media").remove([storagePath]);
    redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=media-record-failed");
  }

  redirect("/castle/locations/THIRD_GALLERY_OFFICE?message=media-uploaded");
}

export async function createGalleryItemAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const actorId = claimsData?.claims?.sub;
  if (!actorId) redirect("/realm");

  const corridorId = read(formData, "corridorId");
  const mediaAssetId = read(formData, "mediaAssetId");
  const title = read(formData, "title");
  const description = read(formData, "description");
  const visibilityState = read(formData, "visibilityState");

  if (
    !GALLERY_LOCATION_IDS.includes(corridorId as (typeof GALLERY_LOCATION_IDS)[number]) ||
    !validUuid(mediaAssetId) ||
    title.length < 1 || title.length > 180 ||
    description.length > 3000 ||
    !["PUBLIC", "RESTRICTED", "ARCHIVED"].includes(visibilityState)
  ) redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=invalid-exhibit");

  const { data: asset, error: assetError } = await supabase
    .from("media_assets")
    .select("id, storage_bucket, media_type")
    .eq("id", mediaAssetId)
    .maybeSingle();

  if (assetError || !asset || asset.storage_bucket !== "castle-media" || !["IMAGE", "VIDEO"].includes(asset.media_type)) {
    redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=media-asset-unavailable");
  }

  const { data: lastItem } = await supabase
    .from("gallery_items")
    .select("display_order")
    .eq("corridor_id", corridorId)
    .order("display_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("gallery_items").insert({
    corridor_id: corridorId,
    media_asset_id: mediaAssetId,
    title,
    description: description || null,
    visibility_state: visibilityState,
    display_order: (lastItem?.display_order ?? 0) + 1,
    created_by: actorId,
  });

  if (error) redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=exhibit-create-failed");
  redirect("/castle/locations/THIRD_GALLERY_OFFICE?message=exhibit-created");
}

export async function updateGalleryItemAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const itemId = read(formData, "itemId");
  const visibilityState = read(formData, "visibilityState");
  if (!validUuid(itemId) || !["PUBLIC", "RESTRICTED", "ARCHIVED"].includes(visibilityState)) {
    redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=invalid-exhibit");
  }

  const { error } = await supabase
    .from("gallery_items")
    .update({ visibility_state: visibilityState })
    .eq("id", itemId);

  if (error) redirect("/castle/locations/THIRD_GALLERY_OFFICE?error=exhibit-update-failed");
  redirect("/castle/locations/THIRD_GALLERY_OFFICE?message=exhibit-updated");
}
