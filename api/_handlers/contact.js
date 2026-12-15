import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
function sameOrigin(req){const o=req.headers.origin;if(!o)return true;try{return new URL(o).host===req.headers.host}catch{return false}}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!sameOrigin(req))return json(res,403,{success:false,error:"Cross-origin request denied."});
 if(req.method!=="POST")return methodNotAllowed(res,["POST"]);
 const b=req.body||{},visitorKey=cleanString(b.visitorKey,120);
 if(!visitorKey)return json(res,400,{success:false,error:"Visitor key required."});
 if(!await consumeRateLimit("contact:"+visitorKey+":"+getClientIp(req),300,5))return json(res,429,{success:false,error:"Too many transmissions. Try again later."});
 let identity=null;try{identity=await loadWorldIdentity(req)}catch{}
 const permissions=new Set(identity?.permissions||[]);
 const rank=identity?.rank||"Commoner";
 let urgency="Standard Whisper";
 if(identity){
  if(permissions.has("contact.direct_royal_channel")||rank==="King"||rank==="Emperor")urgency="Direct Royal Channel";
  else if(permissions.has("contact.royal_correspondence")||rank==="Marquise")urgency="Royal Correspondence";
  else if(permissions.has("contact.high_priority")||rank==="Count")urgency="High-Priority Summons";
  else if(permissions.has("contact.priority")||["Baron","Viscount"].includes(rank))urgency="Priority Summons";
 }
 const r=await supabaseRequest("contact_submissions",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({
  visitor_key:visitorKey,signet:identity?.displayName||identity?.signet||cleanString(b.signet||"Unknown Soul",100)||"Unknown Soul",
  urgency,
  message:cleanString(b.message,5000),media_type:cleanString(b.mediaType||"",40)||null,
  media_attached:Boolean(b.mediaAttached),telegram_status:"pending",status:"new"
 })});
 if(!r.response.ok)return json(res,503,{success:false,error:"Transmission could not be recorded."});
 return json(res,201,{success:true,submission:Array.isArray(r.data)?r.data[0]:r.data,recognized:Boolean(identity),rank:identity?.rank||"Unbound Soul",contactPrivileges:urgency});
}