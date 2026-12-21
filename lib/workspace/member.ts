import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";

export async function requireActiveMember() {
  if (!hasSupabasePublicConfig()) redirect("/realm");

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, signet, account_status")
    .eq("id", memberId)
    .maybeSingle();

  if (error || !profile || profile.account_status !== "ACTIVE") {
    redirect("/realm?error=account-restricted");
  }

  return { supabase, memberId, profile };
}
