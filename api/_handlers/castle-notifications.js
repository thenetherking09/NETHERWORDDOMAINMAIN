import {json,methodNotAllowed,cleanString,supabaseRequest} from "../_lib/supabase.js";
import {loadWorldIdentity} from "../_lib/identity.js";

function sameOrigin(req){const origin=req.headers.origin;if(!origin)return true;try{return new URL(origin).host===req.headers.host}catch{return false}}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 res.setHeader("Vary","Cookie");
 if(!sameOrigin(req))return json(res,403,{success:false,error:"Cross-origin request denied."});
 if(req.method!=="GET"&&req.method!=="PATCH"&&req.method!=="POST")return methodNotAllowed(res,["GET","PATCH","POST"]);
 const identity=await loadWorldIdentity(req).catch(()=>null);
 if(!identity)return json(res,401,{success:false,error:"Bind your Signet to view notifications."});
 try{
  if(req.method==="GET"){
   const result=await supabaseRequest("castle_notifications?select=id,event_id,notification_type,title,message,read_at,created_at&member_id=eq."+encodeURIComponent(identity.id)+"&order=created_at.desc&limit=100");
   const notifications=result.data||[];
   return json(res,200,{success:true,notifications,unreadCount:notifications.filter(x=>!x.read_at).length});
  }
  const body=req.body||{},id=body.notificationId===null||body.notificationId===undefined?null:Number(body.notificationId);
  if(id!==null&&(!Number.isSafeInteger(id)||id<1))return json(res,400,{success:false,error:"Invalid notification id."});
  const result=await supabaseRequest("rpc/castle_mark_notifications_read",{
   method:"POST",body:JSON.stringify({p_member_id:identity.id,p_notification_id:id})
  });
  return json(res,200,{success:true,updated:Number(result.data)||0});
 }catch(error){
  console.error("Castle notifications:",error);
  return json(res,503,{success:false,error:"Notifications are temporarily unavailable."});
 }
}
