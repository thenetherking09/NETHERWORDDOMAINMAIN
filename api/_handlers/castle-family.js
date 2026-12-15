import { json,methodNotAllowed,cleanString,supabaseRequest,consumeRateLimit,getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

function sameOrigin(req){
 const origin=req.headers.origin;if(!origin)return true;
 try{return new URL(origin).host===req.headers.host}catch{return false}
}
async function rpc(name,body){
 const result=await supabaseRequest("rpc/"+name,{method:"POST",body:JSON.stringify(body)});
 return result.data;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 res.setHeader("Vary","Cookie");
 if(!sameOrigin(req))return json(res,403,{success:false,error:"Cross-origin request denied."});
 if(req.method!=="GET"&&req.method!=="POST")return methodNotAllowed(res,["GET","POST"]);
 const identity=await loadWorldIdentity(req).catch(()=>null);
 if(!identity)return json(res,401,{success:false,error:"Bind your Signet to manage family links."});
 try{
  if(req.method==="GET"){
   const search=cleanString(req.query?.search,60).replace(/[^A-Za-z0-9 _.-]/g,"").trim();
   if(search){
    if(search.length<2)return json(res,200,{success:true,members:[]});
    if(!await consumeRateLimit("castle-family-search:"+identity.id+":"+getClientIp(req),30,40)){
     return json(res,429,{success:false,error:"Please wait before searching for another Signet."},{"Retry-After":"60"});
    }
    const filter=encodeURIComponent("(signet.ilike.*"+search+"*,display_name.ilike.*"+search+"*)");
    const found=await supabaseRequest("members?select=id,signet,display_name&status=eq.active&is_banned=eq.false&id=neq."+encodeURIComponent(identity.id)+"&or="+filter+"&order=display_name.asc&limit=20");
    return json(res,200,{success:true,members:(found.data||[]).map(member=>({
     id:member.id,signet:member.signet,displayName:member.display_name||member.signet
    }))});
   }
   const links=await supabaseRequest("castle_family_links?select=id,member_id,related_member_id,relationship,status,created_at,updated_at&or=(member_id.eq."+encodeURIComponent(identity.id)+",related_member_id.eq."+encodeURIComponent(identity.id)+")&order=created_at.desc");
   const rows=links.data||[];
   const ids=[...new Set(rows.flatMap(link=>[link.member_id,link.related_member_id]))];
   let memberMap=new Map();
   if(ids.length){
    const members=await supabaseRequest("members?select=id,signet,display_name&id=in."+encodeURIComponent("("+ids.join(",")+")"));
    memberMap=new Map((members.data||[]).map(member=>[member.id,{
     signet:member.signet,displayName:member.display_name||member.signet
    }]));
   }
   return json(res,200,{success:true,links:rows.map(link=>({
    ...link,member:memberMap.get(link.member_id)||null,
    relatedMember:memberMap.get(link.related_member_id)||null
   }))});
  }
  const body=req.body||{},action=cleanString(body.action,40);
  if(action==="request"){
   const targetId=cleanString(body.relatedMemberId,64),relationship=cleanString(body.relationship,20).toLowerCase();
   if(!/^[0-9a-f-]{36}$/i.test(targetId))return json(res,400,{success:false,error:"Select a valid member."});
   const result=await rpc("castle_request_family_link",{p_member_id:identity.id,p_related_member_id:targetId,p_relationship:relationship});
   return json(res,201,{success:true,result});
  }
  if(action==="respond"){
   const linkId=cleanString(body.linkId,64);
   if(!/^[0-9a-f-]{36}$/i.test(linkId)||typeof body.accept!=="boolean")return json(res,400,{success:false,error:"Invalid family link response."});
   const result=await rpc("castle_respond_family_link",{p_member_id:identity.id,p_link_id:linkId,p_accept:body.accept});
   return json(res,200,{success:true,result});
  }
  if(action==="end"){
   const linkId=cleanString(body.linkId,64);
   if(!/^[0-9a-f-]{36}$/i.test(linkId))return json(res,400,{success:false,error:"Invalid family link."});
   const result=await rpc("castle_end_family_link",{p_member_id:identity.id,p_link_id:linkId});
   return json(res,200,{success:true,result});
  }
  return json(res,400,{success:false,error:"Unknown family link operation."});
 }catch(error){
  const message=String(error?.message||"");
  if(/invalid|cannot|not found|no longer|already closed|active/i.test(message))return json(res,400,{success:false,error:message});
  console.error("Castle family link:",error);
  return json(res,503,{success:false,error:"The family registry could not complete the request."});
 }
}
