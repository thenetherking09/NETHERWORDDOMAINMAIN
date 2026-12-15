import { json, supabaseRequest } from "./supabase.js";
import { loadWorldIdentity } from "./identity.js";

const ADMIN_PERMISSIONS = [
  "ADMIN_USERS","ADMIN_GALLERY","ADMIN_ORACLE","ADMIN_COMMUNITY","ADMIN_CHAMBERS",
  "ADMIN_BROADCAST","ADMIN_STATISTICS","ADMIN_MODERATION","ADMIN_SYSTEM"
];

function sameOrigin(req) {
  const origin=req.headers?.origin;
  if(!origin)return true;
  try{return new URL(origin).host===req.headers.host;}catch{return false;}
}

async function loadVerifiedIdentity(req, res) {
  try {
    const identity = await loadWorldIdentity(req);
    if (identity) return identity;
    json(res,401,{success:false,error:"Bind your Signet before using castle administration."});
    return null;
  } catch (error) {
    console.error("Castle authorization identity lookup:",error);
    json(res,503,{success:false,error:"The Signet Registry is temporarily unavailable."});
    return null;
  }
}

async function isSovereign(memberId) {
  const result = await supabaseRequest("rpc/castle_is_sovereign",{
    method:"POST",body:JSON.stringify({p_member_id:memberId})
  });
  return Boolean(result.data);
}

async function hasPermission(memberId,permission) {
  const result = await supabaseRequest("rpc/castle_has_permission",{
    method:"POST",body:JSON.stringify({p_member_id:memberId,p_permission:permission})
  });
  return Boolean(result.data);
}

export async function requireCastlePermission(req,res,permission,{sovereignOnly=false}={}) {
  if(!sameOrigin(req)){
    json(res,403,{success:false,error:"Cross-origin castle administration request denied."});
    return null;
  }
  const identity=await loadVerifiedIdentity(req,res);
  if(!identity)return null;
  try {
    const sovereign=await isSovereign(identity.id);
    if(sovereignOnly&&!sovereign){
      json(res,403,{success:false,error:"This action is reserved for the Emperor's authenticated Signet."});
      return null;
    }
    if(!sovereign&&permission&&!await hasPermission(identity.id,permission)){
      json(res,403,{success:false,error:"Missing required castle permission: "+permission});
      return null;
    }
    return {...identity,isSovereign:sovereign};
  }catch(error){
    console.error("Castle authorization check:",error);
    json(res,503,{success:false,error:"Castle authorization could not be verified."});
    return null;
  }
}

export async function requireAnyCastleAdmin(req,res) {
  if(!sameOrigin(req)){
    json(res,403,{success:false,error:"Cross-origin castle administration request denied."});
    return null;
  }
  const identity=await loadVerifiedIdentity(req,res);
  if(!identity)return null;
  try{
    const sovereign=await isSovereign(identity.id);
    if(sovereign)return {...identity,isSovereign:true};
    const checks=await Promise.all(ADMIN_PERMISSIONS.map(permission=>hasPermission(identity.id,permission)));
    const permissions=ADMIN_PERMISSIONS.filter((_,index)=>checks[index]);
    if(!permissions.length){
      json(res,403,{success:false,error:"Your Signet has no delegated castle administration permissions."});
      return null;
    }
    return {...identity,isSovereign:false,adminPermissions:permissions};
  }catch(error){
    console.error("Castle admin permission check:",error);
    json(res,503,{success:false,error:"Castle administration permissions could not be verified."});
    return null;
  }
}

export async function requireCastleAnyPermission(req,res,permissions=[]) {
  if(!sameOrigin(req)){
    json(res,403,{success:false,error:"Cross-origin castle administration request denied."});
    return null;
  }
  const identity=await loadVerifiedIdentity(req,res);
  if(!identity)return null;
  try{
    const sovereign=await isSovereign(identity.id);
    if(sovereign)return {...identity,isSovereign:true};
    const checks=await Promise.all(permissions.map(permission=>hasPermission(identity.id,permission)));
    const allowed=permissions.filter((_,index)=>checks[index]);
    if(!allowed.length){
      json(res,403,{success:false,error:"One of these castle permissions is required: "+permissions.join(", ")});
      return null;
    }
    return {...identity,isSovereign:false,adminPermissions:allowed};
  }catch(error){
    console.error("Castle permission check:",error);
    json(res,503,{success:false,error:"Castle authorization could not be verified."});
    return null;
  }
}
