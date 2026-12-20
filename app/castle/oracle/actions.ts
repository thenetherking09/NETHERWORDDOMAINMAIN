"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const PROMPTS: Record<string, string> = {
  CONSIDER_A_CHOICE: "What decision deserves patience rather than urgency?",
  REMEMBER_AIM: "What matters most in the long view?",
  RELEASE_NOISE: "What can be set aside without losing what is important?",
  DEFINE_BOUNDARY: "Which boundary would make your next step clearer?",
  PRESERVE_LESSON: "What lesson from recent events should be preserved?",
};

function read(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveOracleReflectionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");

  const promptCode = read(formData, "promptCode");
  const reflection = read(formData, "reflection");
  const prompt = PROMPTS[promptCode];

  if (!prompt || reflection.length < 1 || reflection.length > 8000) {
    redirect("/castle/locations/FIRST_ORACLE_CHAMBER?error=invalid-reflection");
  }

  const { error } = await supabase.from("oracle_entries").insert({
    owner_id: memberId,
    entry_type: "NOTE",
    title: prompt,
    content: { prompt_code: promptCode, prompt, reflection },
  });

  if (error) redirect("/castle/locations/FIRST_ORACLE_CHAMBER?error=oracle-save-failed");
  redirect("/castle/locations/FIRST_ORACLE_CHAMBER?message=reflection-saved");
}
