import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function getSafeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/realm";
  }

  try {
    const resolved = new URL(value, "https://netherworld.invalid");
    return resolved.origin === "https://netherworld.invalid"
      ? `${resolved.pathname}${resolved.search}${resolved.hash}`
      : "/realm";
  } catch {
    return "/realm";
  }
}

export async function GET(request: NextRequest) {
  const nextPath = getSafeNextPath(request.nextUrl.searchParams.get("next"));
  const code = request.nextUrl.searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(
      new URL("/realm?error=confirmation-failed", request.url),
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(
      new URL("/realm?error=confirmation-failed", request.url),
    );
  }

  return NextResponse.redirect(new URL(nextPath, request.url));
}
