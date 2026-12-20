"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AMBIENCE_KEYS, type AmbienceLevels, DEFAULT_AMBIENCE_LEVELS } from "@/lib/world/ambience";
import { createClient } from "@/lib/supabase/server";

const NAVIGATION_MODES = ["KEYBOARD", "CLICK_TO_MOVE", "TOUCH", "ADAPTIVE"] as const;
const TRANSITION_MODES = ["CINEMATIC", "INSTANT", "BOTH"] as const;
const CONTRAST_MODES = ["STANDARD", "HIGH"] as const;
const TEXT_SCALES = ["NORMAL", "LARGE", "EXTRA_LARGE"] as const;

function readValue(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updateMemberPreferencesAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims?.sub) redirect("/realm");

  const navigationMode = readValue(formData, "navigationMode");
  const transitionMode = readValue(formData, "transitionMode");
  const colorContrast = readValue(formData, "colorContrast");
  const textScale = readValue(formData, "textScale");
  const masterVolumeRaw = Number(readValue(formData, "masterVolume"));
  const masterVolume = Number.isFinite(masterVolumeRaw)
    ? Math.min(1, Math.max(0, masterVolumeRaw))
    : 0.35;

  if (
    !NAVIGATION_MODES.includes(navigationMode as (typeof NAVIGATION_MODES)[number]) ||
    !TRANSITION_MODES.includes(transitionMode as (typeof TRANSITION_MODES)[number]) ||
    !CONTRAST_MODES.includes(colorContrast as (typeof CONTRAST_MODES)[number]) ||
    !TEXT_SCALES.includes(textScale as (typeof TEXT_SCALES)[number])
  ) {
    redirect("/castle/locations/BASEMENT_PREFERENCE_ROOM?error=invalid-preferences");
  }

  const { data, error } = await supabase
    .from("member_preferences")
    .update({
      navigation_mode: navigationMode,
      transition_mode: transitionMode,
      reduced_motion: formData.get("reducedMotion") === "on",
      ambient_audio_enabled: formData.get("ambientAudioEnabled") === "on",
      master_volume: masterVolume,
      color_contrast: colorContrast,
      text_scale: textScale,
    })
    .eq("member_id", claims.sub)
    .select("member_id")
    .maybeSingle();

  if (error || !data) {
    redirect("/castle/locations/BASEMENT_PREFERENCE_ROOM?error=save-failed");
  }

  redirect("/castle/locations/BASEMENT_PREFERENCE_ROOM?message=saved");
}


export async function saveAmbienceLevelsAction(
  _previousState: { status: "idle" | "saved" | "error" },
  formData: FormData,
): Promise<{ status: "idle" | "saved" | "error" }> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) return { status: "error" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(readValue(formData, "ambienceLevels"));
  } catch {
    return { status: "error" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { status: "error" };
  }

  const source = parsed as Record<string, unknown>;
  const levels = Object.fromEntries(
    AMBIENCE_KEYS.map((key) => {
      const raw = source[key];
      if (typeof raw !== "number" || !Number.isFinite(raw)) {
        return [key, DEFAULT_AMBIENCE_LEVELS[key]];
      }
      return [key, Math.min(1, Math.max(0, raw))];
    }),
  ) as AmbienceLevels;

  const rawVolume = Number(readValue(formData, "masterVolume"));
  const masterVolume = Number.isFinite(rawVolume)
    ? Math.min(1, Math.max(0, rawVolume))
    : 0.35;

  const { data, error } = await supabase
    .from("member_preferences")
    .update({ ambience_levels: levels, master_volume: masterVolume })
    .eq("member_id", memberId)
    .select("member_id")
    .maybeSingle();

  if (error || !data) return { status: "error" };

  revalidatePath("/castle", "layout");
  return { status: "saved" };
}
