"use server";

import { headers } from "next/headers";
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

async function getEmailConfirmationRedirect(): Promise<string | undefined> {
  const requestHeaders = await headers();
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const requestOrigin = requestHeaders.get("origin");
  const requestHost =
    requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    requestHeaders.get("host");

  try {
    const origin = configuredOrigin || requestOrigin;
    if (!origin) return undefined;

    const url = new URL(origin);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return undefined;
    }

    if (
      !configuredOrigin &&
      requestHost &&
      url.host.toLowerCase() !== requestHost.toLowerCase()
    ) {
      return undefined;
    }

    return new URL("/auth/callback?next=%2Frealm", url).toString();
  } catch {
    return undefined;
  }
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
  const emailRedirectTo = await getEmailConfirmationRedirect();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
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
