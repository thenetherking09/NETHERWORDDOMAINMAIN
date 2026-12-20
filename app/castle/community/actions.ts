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

async function requireMember() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");
  return { supabase, memberId };
}

export async function joinCommunitySpaceAction(formData: FormData) {
  const { supabase, memberId } = await requireMember();
  const spaceId = read(formData, "spaceId");
  if (!validUuid(spaceId)) redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=invalid-space");

  const { data: existing, error: lookupError } = await supabase
    .from("community_memberships")
    .select("status")
    .eq("space_id", spaceId)
    .eq("member_id", memberId)
    .maybeSingle();

  if (lookupError) redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=join-failed");
  if (existing) redirect("/castle/locations/FIRST_COMMUNITY_HALL?message=membership-exists");

  const { error } = await supabase.from("community_memberships").insert({
    space_id: spaceId,
    member_id: memberId,
    member_role: "MEMBER",
    status: "ACTIVE",
  });

  if (error) redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=join-failed");
  redirect("/castle/locations/FIRST_COMMUNITY_HALL?message=joined");
}

export async function createCommunityPostAction(formData: FormData) {
  const { supabase, memberId } = await requireMember();
  const spaceId = read(formData, "spaceId");
  const body = read(formData, "body");

  if (!validUuid(spaceId) || body.length < 1 || body.length > 10000) {
    redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=invalid-post");
  }

  const { error } = await supabase.from("community_posts").insert({
    space_id: spaceId,
    author_id: memberId,
    body,
    status: "PUBLISHED",
  });

  if (error) redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=post-failed");
  redirect("/castle/locations/FIRST_COMMUNITY_HALL?message=posted");
}

export async function createCommunityCommentAction(formData: FormData) {
  const { supabase, memberId } = await requireMember();
  const postId = read(formData, "postId");
  const body = read(formData, "body");

  if (!validUuid(postId) || body.length < 1 || body.length > 5000) {
    redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=invalid-comment");
  }

  const { error } = await supabase.from("community_comments").insert({
    post_id: postId,
    author_id: memberId,
    body,
    status: "PUBLISHED",
  });

  if (error) redirect("/castle/locations/FIRST_COMMUNITY_HALL?error=comment-failed");
  redirect("/castle/locations/FIRST_COMMUNITY_HALL?message=commented");
}
