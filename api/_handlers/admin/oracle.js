import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest,json,methodNotAllowed } from "../../_lib/supabase.js";

export default async function handler(req,res) {
  const admin=await requireCastlePermission(req,res,"ADMIN_ORACLE");
  if (!admin) return;
  res.setHeader("Cache-Control","no-store");
  try {
    if (req.method==="GET") {
      const [settings,memory,progress]=await Promise.all([
        supabaseRequest("castle_oracle_settings?select=*&id=eq.1&limit=1"),
        supabaseRequest("oracle_memory?select=visitor_key,member_signet,updated_at&order=updated_at.desc&limit=100"),
        supabaseRequest("oracle_story_progress?select=story_id,completed,updated_at&order=updated_at.desc&limit=100")
      ]);
      return json(res,200,{
        success:true,
        settings:settings.data?.[0] || null,
        recentMemory:(memory.data||[]).map(row=>({memberSignet:row.member_signet,updatedAt:row.updated_at,hasMember:!!row.member_signet})),
        storyProgress:progress.data||[]
      });
    }
    if (req.method!=="PATCH" && req.method!=="POST") return methodNotAllowed(res,["GET","PATCH","POST"]);
    const body=req.body||{};
    if (typeof body.enabled!=="boolean" || typeof body.voiceEnabled!=="boolean") {
      return json(res,400,{success:false,error:"Oracle enabled and voiceEnabled must be boolean values."});
    }
    const maxHistory=Number(body.maxHistory),memoryLimit=Number(body.memoryLimit);
    if (!Number.isInteger(maxHistory)||maxHistory<4||maxHistory>30||
        !Number.isInteger(memoryLimit)||memoryLimit<4||memoryLimit>40) {
      return json(res,400,{success:false,error:"Oracle history must be 4–30 and memory limit 4–40."});
    }
    const message=String(body.maintenanceMessage||"").trim().slice(0,300);
    const result=await supabaseRequest("rpc/castle_update_oracle_settings",{
      method:"POST",
      body:JSON.stringify({
        p_actor_id:admin.id,p_enabled:body.enabled,p_voice_enabled:body.voiceEnabled,
        p_max_history:maxHistory,p_memory_limit:memoryLimit,p_maintenance_message:message
      })
    });
    return json(res,200,{success:true,settings:result.data});
  } catch(error) {
    const message=String(error?.message||"");
    if (/permission|required|outside allowed|too long/i.test(message)) return json(res,403,{success:false,error:message});
    console.error("Oracle administration:",error);
    return json(res,503,{success:false,error:"Oracle administration could not complete the request."});
  }
}
