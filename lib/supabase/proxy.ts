import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig, hasSupabasePublicConfig } from "./env";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // The public entrance remains renderable before Supabase credentials are
  // configured. Authentication routes activate as soon as valid keys exist.
  if (!hasSupabasePublicConfig()) {
    return response;
  }

  const { url, key } = getSupabasePublicConfig();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Refresh and verify the cookie-backed token. Protected pages and data
  // operations still perform their own server-side authorization checks.
  await supabase.auth.getClaims();

  return response;
}
