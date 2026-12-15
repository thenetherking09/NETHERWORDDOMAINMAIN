import { json, methodNotAllowed, cleanString, supabaseRequest } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

function sameOrigin(req) {
  const origin=req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host===req.headers.host; } catch { return false; }
}
async function rpc(name,body) {
  const result=await supabaseRequest("rpc/"+name,{method:"POST",body:JSON.stringify(body)});
  return result.data;
}
async function canEnter(memberId,chamberId) {
  return Boolean(await rpc("castle_can_access_chamber",{p_member_id:memberId,p_chamber_id:chamberId}));
}

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Vary","Cookie");
  if (!sameOrigin(req)) return json(res,403,{success:false,error:"Cross-origin request denied."});
  if (req.method!=="GET" && req.method!=="POST") return methodNotAllowed(res,["GET","POST"]);
  const identity=await loadWorldIdentity(req).catch(error=>{
    console.error("Castle chamber identity:",error);
    return null;
  });
  if (!identity) return json(res,401,{success:false,error:"Bind your Signet before entering the chamber registry."});

  try {
    if (req.method==="GET") {
      const requestUrl=new URL(req.url||"/","https://"+(req.headers.host||"localhost"));
      const chamberId=cleanString(requestUrl.searchParams.get("id"),64);
      if (chamberId) {
        if (!/^[0-9a-f-]{36}$/i.test(chamberId)) return json(res,400,{success:false,error:"Invalid chamber."});
        const result=await supabaseRequest("castle_chambers?select=id,owner_id,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy,status&id=eq."+encodeURIComponent(chamberId)+"&status=eq.active&limit=1");
        const chamber=result.data?.[0];
        if (!chamber) return json(res,404,{success:false,error:"Chamber not found."});
        const access=await canEnter(identity.id,chamberId);
        const canEdit=Boolean(await rpc("castle_can_edit_chamber",{p_member_id:identity.id,p_chamber_id:chamberId}));
        const isOwner=chamber.owner_id===identity.id;
        const adminChambers=Boolean(await rpc("castle_has_permission",{p_member_id:identity.id,p_permission:"ADMIN_CHAMBERS"}));
        if (access) {
          const privateData=await supabaseRequest("castle_chambers?select=customization&id=eq."+encodeURIComponent(chamberId)+"&limit=1");
          chamber.customization=privateData.data?.[0]?.customization || {};
        }
        if (isOwner || adminChambers) {
          const accessRows=await supabaseRequest("castle_chamber_access?select=member_id,access_level,granted_by,created_at&chamber_id=eq."+encodeURIComponent(chamberId));
          chamber.accessList=accessRows.data||[];
        }
        return json(res,200,{success:true,chamber:{...chamber,canEnter:access,canEdit,canManageAccess:isOwner||adminChambers}});
      }
      const [chambers,invitations,ownRows]=await Promise.all([
        supabaseRequest("castle_chambers?select=id,owner_id,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy,status&status=eq.active&order=floor_number.asc"),
        supabaseRequest("castle_chamber_invitations?select=id,chamber_id,invited_by,status,expires_at,created_at&invited_member_id=eq."+encodeURIComponent(identity.id)+"&status=eq.pending&or=(expires_at.is.null,expires_at.gt."+encodeURIComponent(new Date().toISOString())+")&order=created_at.desc"),
        supabaseRequest("castle_chambers?select=id,owner_id,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy,status&owner_id=eq."+encodeURIComponent(identity.id)+"&status=eq.active&limit=1")
      ]);
      const visible=(chambers.data||[]).filter(chamber=>
        chamber.owner_id===identity.id || chamber.visibility_state==="PUBLIC" || chamber.visibility_state==="DISCOVERABLE_LOCKED"
      );
      const enriched=await Promise.all(visible.map(async chamber=>({
        ...chamber,canEnter:await canEnter(identity.id,chamber.id)
      })));
      const ownChamber=ownRows.data?.[0]||(chambers.data||[]).find(chamber=>chamber.owner_id===identity.id)||null;
      let ownCustomization={};
      let themeOptions={};
      let ownAccessList=[];
      if(ownChamber){
        const [privateData,themeData,accessRows]=await Promise.all([
          supabaseRequest("castle_chambers?select=customization&id=eq."+encodeURIComponent(ownChamber.id)+"&limit=1"),
          supabaseRequest("castle_chamber_themes?select=configuration&theme_tier=eq."+encodeURIComponent(ownChamber.theme_tier)+"&enabled=eq.true&limit=1"),
          supabaseRequest("castle_chamber_access?select=member_id,access_level,granted_by,created_at&chamber_id=eq."+encodeURIComponent(ownChamber.id))
        ]);
        ownCustomization=privateData.data?.[0]?.customization||{};
        themeOptions=themeData.data?.[0]?.configuration||{};
        const accessRowsData=accessRows.data||[];
        const accessMemberIds=[...new Set(accessRowsData.map(row=>row.member_id))];
        let accessMembers=new Map();
        if(accessMemberIds.length){
          const memberRows=await supabaseRequest("members?select=id,signet,display_name&id=in."+encodeURIComponent("("+accessMemberIds.join(",")+")"));
          accessMembers=new Map((memberRows.data||[]).map(member=>[member.id,{
            signet:member.signet,displayName:member.display_name||member.signet
          }]));
        }
        ownAccessList=accessRowsData.map(row=>({...row,member:accessMembers.get(row.member_id)||null}));
      }
      const pendingInvitations=(invitations.data||[]).map(invitation=>({
        ...invitation,
        chamberName:(chambers.data||[]).find(chamber=>chamber.id===invitation.chamber_id)?.display_name||"Castle Chamber"
      }));
      return json(res,200,{
        success:true,chambers:enriched,invitations:pendingInvitations,identity,
        ownChamber:ownChamber?{...ownChamber,customization:ownCustomization}:null,
        themeOptions,ownAccessList
      });
    }

    const body=req.body||{};
    const action=cleanString(body.action,40);
    if (action==="invite") {
      const chamberId=cleanString(body.chamberId,64),memberId=cleanString(body.memberId,64);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId)||!/^[0-9a-f-]{36}$/i.test(memberId)) return json(res,400,{success:false,error:"Select a valid chamber and member."});
      const expiryDate=body.expiresAt ? new Date(body.expiresAt) : null;
      if (expiryDate && Number.isNaN(expiryDate.getTime())) return json(res,400,{success:false,error:"Invalid invitation expiry date."});
      const expiresAt=expiryDate ? expiryDate.toISOString() : null;
      const result=await rpc("castle_invite_to_chamber",{p_actor_id:identity.id,p_chamber_id:chamberId,p_invited_member_id:memberId,p_expires_at:expiresAt});
      return json(res,200,{success:true,result});
    }
    if (action==="respond_invitation") {
      const invitationId=cleanString(body.invitationId,64);
      if (!/^[0-9a-f-]{36}$/i.test(invitationId)||typeof body.accept!=="boolean") return json(res,400,{success:false,error:"Invalid invitation response."});
      const result=await rpc("castle_respond_chamber_invitation",{p_member_id:identity.id,p_invitation_id:invitationId,p_accept:body.accept});
      if (result?.status==="expired") return json(res,410,{success:false,result,error:"This chamber invitation has expired."});
      return json(res,200,{success:true,result});
    }
    if (action==="update_customization") {
      const chamberId=cleanString(body.chamberId,64);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId)||!body.customization||typeof body.customization!=="object"||Array.isArray(body.customization)) {
        return json(res,400,{success:false,error:"Invalid chamber customization."});
      }
      if (JSON.stringify(body.customization).length>4000) return json(res,400,{success:false,error:"Chamber customization is too large."});
      const result=await rpc("castle_update_chamber_customization",{
        p_actor_id:identity.id,p_chamber_id:chamberId,p_customization:body.customization
      });
      return json(res,200,{success:true,result});
    }
    if (action==="set_access_level") {
      const chamberId=cleanString(body.chamberId,64),memberId=cleanString(body.memberId,64);
      const accessLevel=cleanString(body.accessLevel,20);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId)||!/^[0-9a-f-]{36}$/i.test(memberId)||!["VISITOR","EDITOR","STEWARD"].includes(accessLevel)) {
        return json(res,400,{success:false,error:"Invalid chamber access assignment."});
      }
      const result=await rpc("castle_set_chamber_access_level",{
        p_actor_id:identity.id,p_chamber_id:chamberId,p_target_member_id:memberId,p_access_level:accessLevel
      });
      return json(res,200,{success:true,result});
    }
    if (action==="revoke_access") {
      const chamberId=cleanString(body.chamberId,64),memberId=cleanString(body.memberId,64);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId)||!/^[0-9a-f-]{36}$/i.test(memberId)) return json(res,400,{success:false,error:"Invalid chamber access target."});
      const result=await rpc("castle_revoke_chamber_access",{p_actor_id:identity.id,p_chamber_id:chamberId,p_target_member_id:memberId});
      return json(res,200,{success:true,result});
    }
    if (action==="set_visibility") {
      const chamberId=cleanString(body.chamberId,64),visibility=cleanString(body.visibility,40);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId)||!["PUBLIC","DISCOVERABLE_LOCKED"].includes(visibility)) return json(res,400,{success:false,error:"Invalid chamber visibility."});
      const result=await rpc("castle_set_chamber_visibility",{p_actor_id:identity.id,p_chamber_id:chamberId,p_visibility:visibility});
      return json(res,200,{success:true,result});
    }
    return json(res,400,{success:false,error:"Unknown chamber operation."});
  } catch(error) {
    const message=String(error?.message||"");
    if (/permission|required|owner|sovereign|invitation|chamber not found|not active/i.test(message)) return json(res,403,{success:false,error:message});
    if (/invalid|unknown|expired|no longer pending|customization|theme tier|available at the chamber/i.test(message)) return json(res,400,{success:false,error:message});
    console.error("Castle chamber operation:",error);
    return json(res,503,{success:false,error:"The chamber registry could not complete the request."});
  }
}
