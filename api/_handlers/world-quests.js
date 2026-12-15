import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
const RANKS=["Commoner","Baron","Viscount","Count","Marquise","King","Emperor"];
const LOCATIONS=new Set(["village","forest","shrine"]);
function sameOrigin(req){const origin=req.headers.origin;if(!origin)return true;try{return new URL(origin).host===req.headers.host}catch{return false}}
function canSeeQuest(quest,identity){
 const rank=RANKS.indexOf(identity.rank);
 if(quest.rank_requirement){const required=RANKS.indexOf(quest.rank_requirement);if(required<0||rank<required)return false}
 return !quest.required_permission||identity.permissions.includes(quest.required_permission);
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!sameOrigin(req))return json(res,403,{success:false,error:"Cross-origin request denied."});
 const identity=await loadWorldIdentity(req).catch(()=>null);
 if(!identity)return json(res,401,{success:false,error:"Bind your soul before entering the realm's chronicle."});
 if(req.method==="GET"){
  const location=cleanString(req.query?.location||"",20);
  if(location&&!LOCATIONS.has(location))return json(res,400,{success:false,error:"Unknown chronicle location."});
  try{
   await supabaseRequest("rpc/sync_world_quest_progress",{method:"POST",body:JSON.stringify({p_member_id:identity.id})}).catch(()=>null);
   const [questsResult,progressResult]=await Promise.all([
    supabaseRequest("world_quests?select=id,quest_key,title,description,location,objective_type,objective_target,reward_tribute,rank_requirement,required_permission,active,sort_order&active=eq.true&order=sort_order.asc"),
    supabaseRequest("member_world_quests?select=quest_id,quest_key,status,progress,accepted_at,completed_at&member_id=eq."+encodeURIComponent(identity.id))
   ]);
   const progressByKey=new Map((progressResult.data||[]).map(row=>[row.quest_key,row]));
   const quests=(questsResult.data||[]).filter(q=>(!location||q.location===location)&&canSeeQuest(q,identity)).map(q=>({...q,player:progressByKey.get(q.quest_key)||{status:"available",progress:0}}));
   return json(res,200,{success:true,quests});
  }catch(error){
   console.error("World quest registry:",error);
   return json(res,503,{success:false,error:"The chronicle registry awaits its final database installation."});
  }
 }
 if(req.method!=="POST")return methodNotAllowed(res,["GET","POST"]);
 if(!await consumeRateLimit("world-quest:"+identity.id+":"+getClientIp(req),60,15))return json(res,429,{success:false,error:"The chronicle asks you to pause before another action."},{"Retry-After":"60"});
 const body=req.body||{},action=cleanString(body.action,20),questKey=cleanString(body.questKey,80);
 if(action==="sync"){
  try{
   const result=await supabaseRequest("rpc/sync_world_quest_progress",{method:"POST",body:JSON.stringify({p_member_id:identity.id})});
   return json(res,200,{success:true,result:result.data});
  }catch(error){console.error("Quest progress sync:",error);return json(res,503,{success:false,error:"The chronicle could not synchronize your recorded deeds yet."})}
 }
 if(!["accept","claim","abandon"].includes(action)||!/^[a-z0-9][a-z0-9_-]{1,79}$/i.test(questKey)){
  return json(res,400,{success:false,error:"Invalid quest instruction."});
 }
 try{
  const result=await supabaseRequest("rpc/resolve_world_quest",{method:"POST",body:JSON.stringify({p_member_id:identity.id,p_quest_key:questKey,p_action:action})});
  return json(res,200,{success:true,result:result.data});
 }catch(error){
  const message=String(error.message||"");
  if(/objective|not.*complete|progress/i.test(message))return json(res,409,{success:false,error:"The required objective has not yet been fulfilled."});
  if(/rank|permission|locked|forbidden/i.test(message))return json(res,403,{success:false,error:"Your current standing does not permit this quest."});
  if(/not found|inactive|unknown quest/i.test(message))return json(res,404,{success:false,error:"That quest is no longer available."});
  if(/already|not active|not accepted/i.test(message))return json(res,409,{success:false,error:"This quest cannot be changed from its current state."});
  console.error("World quest action:",error);
  return json(res,503,{success:false,error:"The chronicle could not seal this quest action."});
 }
}
