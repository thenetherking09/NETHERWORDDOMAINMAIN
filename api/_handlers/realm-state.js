import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
function sameOrigin(req){const o=req.headers.origin;if(!o)return true;try{return new URL(o).host===req.headers.host}catch{return false}}
function visitor(req, body) {
  return cleanString(body?.visitorKey || req.query?.visitorKey || req.headers["x-nether-visitor"], 120);
}
function buildState(rows){
 const state={discoveries:[],sigils:[],events:[],flags:{},mood:"WATCHFUL",version:2};
 for(const row of [...(rows||[])].reverse()){
  if(row.event_type==="discovery"&&row.location&&!state.discoveries.includes(row.location))state.discoveries.push(row.location);
  if(row.event_type==="sigil"&&row.sigil&&!state.sigils.includes(row.sigil))state.sigils.push(row.sigil);
  if(row.action==="flag"&&row.flag)state.flags[row.flag]=row.value!==false;
  if(row.action==="mood"&&row.mood)state.mood=row.mood;
  state.events.unshift({type:row.event_type||row.action,name:row.location||row.sigil||row.flag||"",value:row.value,payload:row.payload||{},at:row.created_at});
 }
 state.events=state.events.slice(0,100);
 return state;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!sameOrigin(req))return json(res,403,{success:false,error:"Cross-origin request denied."});
 const body=req.body||{},visitorKey=visitor(req,body);
 if(!visitorKey)return json(res,400,{success:false,error:"Visitor key required."});
 if(req.method==="GET"){
  if(!await consumeRateLimit("realm-state-read:"+visitorKey+":"+getClientIp(req),60,30))return json(res,429,{success:false,error:"Realm state read limit reached."});
  const r=await supabaseRequest("realm_state_events?select=action,event_type,location,sigil,flag,value,mood,payload,created_at&visitor_key=eq."+encodeURIComponent(visitorKey)+"&order=created_at.desc&limit=500");
  if(!r.response.ok)return json(res,503,{success:false,error:"Realm state unavailable."});
  return json(res,200,{success:true,persisted:true,state:buildState(r.data||[])});
 }
 if(req.method!=="POST")return methodNotAllowed(res,["GET","POST"]);
 if(!await consumeRateLimit("realm-state:"+visitorKey+":"+getClientIp(req),120,90))return json(res,429,{success:false,error:"Realm state rate limit reached."});
 const action=cleanString(body.action,30);
 const row={visitor_key:visitorKey,member_signet:cleanString(body.signet,100)||null,action,event_type:cleanString(body.eventType,60)||null,location:cleanString(body.location,160)||null,sigil:cleanString(body.sigil,120)||null,flag:cleanString(body.flag,120)||null,value:typeof body.value==="boolean"?body.value:null,mood:cleanString(body.mood,40)||null,payload:body.payload&&typeof body.payload==="object"&&!Array.isArray(body.payload)?body.payload:{}};
 const r=await supabaseRequest("realm_state_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(row)});
 if(!r.response.ok)return json(res,503,{success:false,persisted:false});
 return json(res,200,{success:true,persisted:true});
}