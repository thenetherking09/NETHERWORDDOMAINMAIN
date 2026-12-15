import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET")return methodNotAllowed(res,["GET"]);
  try{
    const identity=await loadWorldIdentity(req);
    if(!identity)return json(res,200,{success:true,authenticated:false,cards:[]});
    const result=await supabaseRequest("member_gallery_cards?select=id,title,rarity,duration_seconds,tribute_paid,created_at&member_id=eq."+encodeURIComponent(identity.id)+"&active=eq.true&order=created_at.desc&limit=100");
    return json(res,200,{success:true,authenticated:true,cards:result.data||[]});
  }catch(error){
    console.error("Member Gallery Cards:",error);
    return json(res,503,{success:false,error:"Your Shrine Card collection is temporarily unavailable."});
  }
}
