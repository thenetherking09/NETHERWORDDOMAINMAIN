import { json, methodNotAllowed } from "../_lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Deprecation", "true");
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  return json(res, 410, {
    success:false,
    retired:true,
    error:"Shrine reward cards have been retired. Gallery Wing collections are curated archive content."
  });
}
