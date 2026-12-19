import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";
export default async function handler(req,res){
 const admin=await requireCastlePermission(req,res,"ADMIN_COMMUNITY");if(!admin)return;
 try{
  if(req.method==="GET"){
   const [c,w]=await Promise.all([
    supabaseRequest("contact_submissions?select=*&order=created_at.desc&limit=100"),
    supabaseRequest("realm_messages?select=*&order=created_at.desc&limit=100")
   ]);
   return json(res,200,{success:true,contacts:c.data||[],whispers:w.data||[]},{"Cache-Control":"no-store"});
  }
  if(req.method!=="PATCH")return methodNotAllowed(res,["GET","PATCH"]);
  const type=cleanString(req.body?.type,20),id=Number(req.body?.id),status=cleanString(req.body?.status,30),note=cleanString(req.body?.note||"",1000);
  if(!["contact","whisper"].includes(type)||!Number.isInteger(id)||id<1)return json(res,400,{success:false,error:"Invalid moderation target."});
  if(type==="contact"){
   if(!["new","reviewed","resolved","hidden"].includes(status))return json(res,400,{success:false,error:"Invalid contact status."});
   const r=await supabaseRequest("contact_submissions?id=eq."+id,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status,admin_note:note||null,updated_at:new Date().toISOString()})});
   return json(res,200,{success:true,item:Array.isArray(r.data)?r.data[0]:r.data});
  }
  if(!["published","hidden","flagged","pending"].includes(status))return json(res,400,{success:false,error:"Invalid whisper status."});
  const r=await supabaseRequest("realm_messages?id=eq."+id,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status})});
  return json(res,200,{success:true,item:Array.isArray(r.data)?r.data[0]:r.data});
 }catch(e){console.error("Community moderation:",e);return json(res,500,{success:false,error:"Community moderation failed."})}
}