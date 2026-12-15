import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";

export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET")return methodNotAllowed(res,["GET"]);
  try{
    if(req.query?.cursor==="1"){
      const latest=await supabaseRequest("world_broadcast_events?select=id&order=id.desc&limit=1");
      return json(res,200,{success:true,cursor:Number(latest.data?.[0]?.id||0),events:[]});
    }
    const after=Math.max(0,Number.parseInt(req.query?.after||"0",10)||0);
    const result=await supabaseRequest("world_broadcast_events?select=id,event_key,location,message,voice_line,audience,created_at&id=gt."+after+"&order=id.asc&limit=10");
    return json(res,200,{success:true,events:result.data||[]});
  }catch(error){
    console.error("World broadcast feed:",error);
    return json(res,503,{success:false,error:"The castle's announcement system is unavailable."});
  }
}
