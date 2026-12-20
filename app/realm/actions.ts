"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";

function readField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function readTrimmedField(formData: FormData, key: string): string {
  return readField(formData, key).trim();
}

export async function signInAction(formData: FormData) {
  if (!hasSupabasePublicConfig()) {
    redirect("/realm?error=portal-not-configured");
  }

  const email = readTrimmedField(formData, "email").toLowerCase();
  const password = readField(formData, "password");

  if (!email || !password) {
    redirect("/realm?error=missing-fields");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/realm?error=sign-in-failed");
  }

  redirect("/realm?message=welcome");
}

export async function signUpAction(formData: FormData) {
  if (!hasSupabasePublicConfig()) {
    redirect("/realm?error=portal-not-configured");
  }

  const displayName = readTrimmedField(formData, "displayName").slice(0, 60);
  const email = readField(formData, "email").toLowerCase();
  const password = readField(formData, "password");

  if (!displayName || !email || password.length < 12) {
    redirect("/realm?error=invalid-registration");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
    },
  });

  if (error || !data.user) {
    redirect("/realm?error=registration-failed");
  }

  // The database auth trigger provisions a Commoner profile and personal
  // chamber. It never grants a title above Commoner or any authority.
  if (!data.session) {
    redirect("/realm?message=confirm-email");
  }

  redirect("/realm?message=account-created");
}

export async function signOutAction() {
  if (!hasSupabasePublicConfig()) {
    redirect("/");
  }

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/realm?message=signed-out");
}
