import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  NOBILITY_HIERARCHY,
  type RankCode,
} from "@/lib/world/nobility";
import { getWorldLocation } from "@/lib/world/locations";
import { normalizeAmbienceLevels, type AmbienceLevels } from "@/lib/world/ambience";

export interface MemberContext {
  memberId: string;
  displayName: string;
  signet: string | null;
  accountActive: boolean;
  rankCode: RankCode;
  titleCode: string;
  titleGender: "male" | "female" | "neutral";
  titleDisplay: string;
  hierarchyOrder: number;
  permissions: ReadonlySet<string>;
  sovereign: boolean;
  navigationMode: "KEYBOARD" | "CLICK_TO_MOVE" | "TOUCH" | "ADAPTIVE";
  transitionMode: "CINEMATIC" | "INSTANT" | "BOTH";
  reducedMotion: boolean;
  ambientAudioEnabled: boolean;
  globalAudioEnabled: boolean;
  masterVolume: number;
  ambienceLevels: AmbienceLevels;
  lightingProfile: "MOONLIT" | "TORCHLIT" | "CANDLELIT" | "IMPERIAL" | "CUSTOM";
  weatherProfile: "CLEAR" | "MIST" | "FOG" | "RAIN";
  timeOfDay: "DAWN" | "DAY" | "DUSK" | "NIGHT";
  fogDensity: number;
  colorContrast: "STANDARD" | "HIGH";
  textScale: "NORMAL" | "LARGE" | "EXTRA_LARGE";
}

const RANK_ROOM_REQUIREMENTS: Record<string, RankCode | "EMPRESS_TITLE"> = {
  FIRST_COMMONS_CHAMBERS: "commoner",
  FIRST_BARON_CHAMBERS: "baron",
  FIRST_VISCOUNT_CHAMBERS: "viscount",
  FIRST_COUNT_CHAMBERS: "count",
  SECOND_MARQUIS_CHAMBERS: "marquis",
  SECOND_DUCAL_CHAMBERS: "duke",
  SECOND_ROYAL_CHAMBERS: "king",
  THIRD_EMPRESS_CHAMBER: "EMPRESS_TITLE",
};

const PERMISSION_ROOM_REQUIREMENTS: Record<string, string> = {
  FIRST_ORACLE_ARCHIVE: "ADMIN_ORACLE",
  THIRD_STAIR_LANDING: "IMPERIAL_ACCESS",
  THIRD_IMPERIAL_ANTECHAMBER: "IMPERIAL_ACCESS",
  THIRD_IMPERIAL_CORRIDOR: "IMPERIAL_ACCESS",
  THIRD_DECREES: "SOVEREIGN",
  THIRD_REALM_CONTROL: "ADMIN_SYSTEM",
  THIRD_USER_REGISTRY: "ADMIN_USERS",
  THIRD_NOBILITY_OFFICE: "SOVEREIGN",
  THIRD_CHAMBER_OFFICE: "ADMIN_CHAMBERS",
  THIRD_GALLERY_OFFICE: "ADMIN_GALLERY",
  THIRD_ORACLE_OFFICE: "ADMIN_ORACLE",
  THIRD_COMMUNITY_OFFICE: "ADMIN_COMMUNITY",
  THIRD_BROADCAST_OFFICE: "ADMIN_BROADCAST",
  THIRD_STATISTICS_OFFICE: "ADMIN_STATISTICS",
  THIRD_SECURITY_OFFICE: "ADMIN_MODERATION",
  THIRD_SYSTEM_ATELIER: "ADMIN_SYSTEM",
  THIRD_REALM_CONTROL_CONSOLE: "ADMIN_SYSTEM",
  THIRD_NOBILITY_CAPACITY_ROOM: "SOVEREIGN",
  THIRD_NOBILITY_APPOINTMENT_ROOM: "SOVEREIGN",
  THIRD_MODERATION_REVIEW_ROOM: "ADMIN_MODERATION",
  THIRD_AUDIT_ARCHIVE: "ADMIN_SYSTEM",
  THIRD_ATMOSPHERE_CONTROL: "ADMIN_SYSTEM",
};

export async function loadMemberContext(
  supabase: SupabaseClient,
  memberId: string,
): Promise<MemberContext | null> {
  const [
    profileResult,
    titleResult,
    permissionsResult,
    authorityResult,
    preferencesResult,
    atmosphereResult,
  ] = await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, signet, account_status")
        .eq("id", memberId)
        .maybeSingle(),
      supabase
        .from("member_titles")
        .select("rank_code, title_code, title_gender")
        .eq("member_id", memberId)
        .eq("is_current", true)
        .maybeSingle(),
      supabase
        .from("member_permissions")
        .select("permission_code, expires_at")
        .eq("member_id", memberId)
        .eq("granted", true)
        .is("revoked_at", null),
      supabase
        .from("authority_assignments")
        .select("id")
        .eq("member_id", memberId)
        .eq("authority_code", "SOVEREIGN")
        .is("revoked_at", null)
        .maybeSingle(),
      supabase
        .from("member_preferences")
        .select("navigation_mode, transition_mode, reduced_motion, ambient_audio_enabled, master_volume, ambience_levels, color_contrast, text_scale")
        .eq("member_id", memberId)
        .maybeSingle(),
      supabase
        .from("atmosphere_settings")
        .select("lighting_profile, weather_profile, time_of_day, fog_density, global_audio_enabled")
        .eq("singleton", true)
        .maybeSingle(),
    ]);

  const profile = profileResult.data;
  if (profileResult.error || !profile) return null;

  const rankCode = (titleResult.data?.rank_code ?? "commoner") as RankCode;
  const rank = NOBILITY_HIERARCHY.find((item) => item.code === rankCode);
  const hierarchyOrder = rank?.order ?? 8;
  const titleGender = (titleResult.data?.title_gender ?? "neutral") as
    | "male"
    | "female"
    | "neutral";
  const titleCode = titleResult.data?.title_code ?? "commoner";
  const titleDisplay =
    titleGender === "female"
      ? rank?.feminineTitle ?? "Commoner"
      : rank?.masculineTitle ?? "Commoner";

  const now = Date.now();
  const permissions = new Set(
    (permissionsResult.data ?? [])
      .filter((permission) => {
        if (!permission.expires_at) return true;
        return new Date(permission.expires_at).getTime() > now;
      })
      .map((permission) => permission.permission_code),
  );

  return {
    memberId,
    displayName: profile.display_name,
    signet: profile.signet,
    accountActive: profile.account_status === "ACTIVE",
    rankCode,
    titleCode,
    titleGender,
    titleDisplay,
    hierarchyOrder,
    permissions,
    sovereign: Boolean(authorityResult.data),
    navigationMode:
      (preferencesResult.data?.navigation_mode as MemberContext["navigationMode"]) ??
      "ADAPTIVE",
    transitionMode:
      (preferencesResult.data?.transition_mode as MemberContext["transitionMode"]) ??
      "BOTH",
    reducedMotion: preferencesResult.data?.reduced_motion ?? false,
    ambientAudioEnabled: preferencesResult.data?.ambient_audio_enabled ?? false,
    globalAudioEnabled: atmosphereResult.data?.global_audio_enabled ?? false,
    masterVolume: Number(preferencesResult.data?.master_volume ?? 0.35),
    ambienceLevels: normalizeAmbienceLevels(preferencesResult.data?.ambience_levels),
    lightingProfile:
      (atmosphereResult.data?.lighting_profile as MemberContext["lightingProfile"]) ?? "MOONLIT",
    weatherProfile:
      (atmosphereResult.data?.weather_profile as MemberContext["weatherProfile"]) ?? "FOG",
    timeOfDay:
      (atmosphereResult.data?.time_of_day as MemberContext["timeOfDay"]) ?? "NIGHT",
    fogDensity: Number(atmosphereResult.data?.fog_density ?? 0.25),
    colorContrast:
      (preferencesResult.data?.color_contrast as MemberContext["colorContrast"]) ??
      "STANDARD",
    textScale:
      (preferencesResult.data?.text_scale as MemberContext["textScale"]) ??
      "NORMAL",
  };
}

export function canEnterStaticLocation(
  member: MemberContext,
  locationId: string,
): boolean {
  if (!member.accountActive) return false;

  const location = getWorldLocation(locationId);
  if (!location) return false;

  switch (location.access) {
    case "PUBLIC":
    case "AUTHENTICATED":
    case "OWNER":
      // OWNER locations are member-scoped application rooms. Their data query
      // must always be filtered by this member's own ID.
      return true;

    case "RANK_POLICY": {
      const requirement = RANK_ROOM_REQUIREMENTS[locationId];
      if (!requirement) return false;
      if (requirement === "EMPRESS_TITLE") {
        return member.sovereign || member.titleCode === "empress";
      }
      const requiredRank = NOBILITY_HIERARCHY.find(
        (rank) => rank.code === requirement,
      );
      return Boolean(
        requiredRank && member.hierarchyOrder <= requiredRank.order,
      );
    }

    case "PERMISSION": {
      const requirement = PERMISSION_ROOM_REQUIREMENTS[locationId];
      if (!requirement) return false;
      if (requirement === "SOVEREIGN") return member.sovereign;
      if (requirement === "IMPERIAL_ACCESS") {
        // Delegated administrators may enter the shared imperial administration
        // areas, but only when they hold one of the explicit castle admin grants.
        // Ordinary or future non-admin permissions must never unlock this floor.
        const hasAdministrativeAuthority = [...member.permissions].some(
          (permission) => permission.startsWith("ADMIN_"),
        );
        return (
          member.sovereign ||
          member.titleCode === "empress" ||
          hasAdministrativeAuthority
        );
      }
      return member.sovereign || member.permissions.has(requirement);
    }

    case "SOVEREIGN":
      return member.sovereign;

    case "INVITATION":
    case "RESTRICTED":
      return false;
  }

  return false;
}

export async function canEnterLocation(
  supabase: SupabaseClient,
  member: MemberContext,
  locationId: string,
): Promise<boolean> {
  if (!member.accountActive) return false;

  if (locationId.startsWith("MEMBER_CHAMBER:")) {
    const { data: chamber, error } = await supabase
      .from("member_chambers")
      .select("id")
      .eq("location_id", locationId)
      .maybeSingle();

    if (error || !chamber) return false;

    const { data, error: accessError } = await supabase.rpc(
      "can_access_chamber",
      { p_chamber_id: chamber.id },
    );

    return !accessError && data === true;
  }

  const location = getWorldLocation(locationId);
  if (!location) return false;

  const { data: registeredLocation, error } = await supabase
    .from("world_locations")
    .select("is_active")
    .eq("location_id", locationId)
    .maybeSingle();

  if (error || !registeredLocation?.is_active) return false;
  return canEnterStaticLocation(member, locationId);
}

export function getActivePermissionGrants<T extends { expires_at: string | null }>(
  grants: T[] | null | undefined,
): T[] {
  const now = Date.now();
  return (grants ?? []).filter(
    (grant) => !grant.expires_at || new Date(grant.expires_at).getTime() > now,
  );
}
