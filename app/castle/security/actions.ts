"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updatePasswordAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims?.sub) redirect("/realm");

  const password = read(formData, "password");
  const confirmation = read(formData, "confirmation");
  if (password.length < 12 || password.length > 128 || password !== confirmation) {
    redirect("/castle/locations/BASEMENT_SECURITY_CHAMBER?error=invalid-password");
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/castle/locations/BASEMENT_SECURITY_CHAMBER?error=password-update-failed");

  redirect("/castle/locations/BASEMENT_SECURITY_CHAMBER?message=password-updated");
}
