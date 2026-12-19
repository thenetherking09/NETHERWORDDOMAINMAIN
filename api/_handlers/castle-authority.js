import { timingSafeEqual } from "node:crypto";
import { json, methodNotAllowed, cleanString, supabaseRequest } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

const RANKS = new Set(["Commoner","Baron","Viscount","Count","Marquis","Duke","King","Emperor"]);
const ACTIONS = new Set(["assign_rank","set_permissions","set_chamber_visibility","assign_chamber","set_rank_capacity","set_challenge_mode","submit_rank_challenge","review_rank_challenge","update_member_name"]);
const PERMISSIONS = new Set([
  "ADMIN_USERS","ADMIN_GALLERY","ADMIN_ORACLE","ADMIN_COMMUNITY","ADMIN_CHAMBERS",
  "ADMIN_BROADCAST","ADMIN_STATISTICS","ADMIN_MODERATION","ADMIN_SYSTEM",
  "chamber.imperial","chamber.special","gallery.hall_of_fame","community.council",
  "oracle.deep_archive","oracle.memory_vault","oracle.vision_chamber","oracle.creation_chamber",
  "contact.priority","contact.high_priority","contact.royal_correspondence","contact.direct_royal_channel",
  "gallery.special_download","gallery.bind_relic","archive.forbidden"
]);

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

async function rpc(name, body) {
  const result = await supabaseRequest("rpc/" + name, {
    method: "POST",
    body: JSON.stringify(body)
  });
  return result.data;
}

async function hasPermission(memberId, permission) {
  return Boolean(await rpc("castle_has_permission", {
    p_member_id: memberId,
    p_permission: permission
  }));
}

async function isSovereign(memberId) {
  return Boolean(await rpc("castle_is_sovereign", { p_member_id: memberId }));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");
  if (!sameOrigin(req)) return json(res, 403, { success:false, error:"Cross-origin request denied." });
  if (req.method !== "GET" && req.method !== "POST") return methodNotAllowed(res, ["GET","POST"]);

  let identity;
  try {
    identity = await loadWorldIdentity(req);
  } catch (error) {
    console.error("Castle authority identity:", error);
    return json(res, 503, { success:false, error:"The Signet Registry is temporarily unavailable." });
  }
  if (!identity) return json(res, 401, { success:false, error:"Bind your Signet before entering the authority registry." });

  try {
    let sovereign = await isSovereign(identity.id);

    // A Signet is a public identifier, not proof of ownership. Never bind the
    // Emperor automatically merely because a newly registered account uses
    // the canonical text. Bootstrap requires a separate server-only secret.
    if (req.method === "POST" && cleanString(req.body?.action, 40) === "bootstrap_sovereign") {
      const canonicalSignet = "NETHERWORLD DOMAIN EMPEROR";
      const expectedSecret = String(process.env.NETHER_EMPEROR_BOOTSTRAP_KEY || "");
      const suppliedSecret = String(req.body?.bootstrapKey || "");
      if (identity.signet !== canonicalSignet) {
        return json(res, 403, { success:false, error:"Only the canonical Emperor Signet may request founder binding." });
      }
      if (!expectedSecret) {
        return json(res, 503, { success:false, error:"The one-time Emperor bootstrap key is not configured." });
      }
      const expected = Buffer.from(expectedSecret, "utf8");
      const supplied = Buffer.from(suppliedSecret, "utf8");
      if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
        return json(res, 403, { success:false, error:"Founder verification failed." });
      }
      const result = await rpc("castle_bootstrap_sovereign", {
        p_member_id: identity.id,
        p_signet: canonicalSignet
      });
      const confirmed = await isSovereign(identity.id);
      if (!confirmed) throw new Error("Founder Signet bootstrap did not confirm sovereign authority.");
      return json(res, 200, { success:true, sovereign:true, result });
    }

    if (req.method === "GET") {
      const adminCodes=["ADMIN_USERS","ADMIN_GALLERY","ADMIN_ORACLE","ADMIN_COMMUNITY","ADMIN_CHAMBERS","ADMIN_BROADCAST","ADMIN_STATISTICS","ADMIN_MODERATION","ADMIN_SYSTEM"];
      const adminChecks=await Promise.all(adminCodes.map(code=>hasPermission(identity.id,code)));
      const hasAnyAdminPermission=sovereign || adminChecks.some(Boolean);
      const canUsers = sovereign || adminChecks[0];
      const canChambers = sovereign || adminChecks[4];
      if (!hasAnyAdminPermission) {
        return json(res, 403, { success:false, error:"Your Signet has no castle administration authority." });
      }
      const canAudit=sovereign || adminChecks[8];
      const [capacity,titles,catalog,members,chambers,config,challenges,audit,decrees] = await Promise.all([
        supabaseRequest("castle_rank_capacity?select=rank_code,title_gender,capacity,enabled&order=rank_code.asc"),
        supabaseRequest("castle_titles?select=title_code,rank_code,title_gender,display_title,enabled&order=rank_code.asc"),
        supabaseRequest("castle_permission_catalog?select=permission_code,description,permission_group,is_admin_permission,sovereign_only_grant&order=permission_group.asc,permission_code.asc"),
        canUsers ? supabaseRequest("members?select=id,signet,display_name,status,is_banned,joined_at&order=joined_at.asc&limit=1000") : Promise.resolve({data:[]}),
        canChambers ? supabaseRequest("castle_chambers?select=id,owner_id,chamber_key,display_name,floor_number,theme_tier,visibility_state,rank_requirement,access_policy,status&order=floor_number.asc") : Promise.resolve({data:[]}),
        sovereign ? supabaseRequest("castle_authority_config?select=rank_challenge_mode,sovereign_member_id&id=eq.1&limit=1") : Promise.resolve({data:[]}),
        sovereign ? supabaseRequest("castle_rank_challenges?select=id,challenger_id,target_member_id,target_rank,status,reason,created_at&status=eq.pending&order=created_at.asc") : Promise.resolve({data:[]}),
        canAudit ? supabaseRequest("castle_audit_log?select=id,actor_id,target_id,action,previous_values,new_values,reason,source,decree_id,event_id,created_at&order=created_at.desc&limit=100") : Promise.resolve({data:[]}),
        canAudit ? supabaseRequest("imperial_decrees?select=id,decree_number,actor_id,target_id,action,previous_values,new_values,reason,created_at&order=created_at.desc&limit=100") : Promise.resolve({data:[]})
      ]);
      const profileRows = canUsers ? (await supabaseRequest("member_world_profiles?select=member_id,rank,title,title_code,chamber&limit=1000")).data || [] : [];
      const profileMap = new Map(profileRows.map(row => [row.member_id,row]));
      const registryMembers = (members.data || []).map(member => ({...member,profile:profileMap.get(member.id)||null}));
      const memberPermissions = sovereign ? (await supabaseRequest("member_permissions?select=member_id,permission,granted&granted=eq.true&revoked_at=is.null&or=(expires_at.is.null,expires_at.gt."+encodeURIComponent(new Date().toISOString())+")")).data || [] : [];
      return json(res,200,{
        success:true,
        authority:{isSovereign:sovereign,signet:identity.signet,permissions:identity.permissions || []},
        ranks:["Commoner","Baron","Viscount","Count","Marquis","Duke","King","Emperor"],
        capacity:capacity.data || [],
        titles:titles.data || [],
        permissionCatalog:(catalog.data || []).filter(x => sovereign || !x.sovereign_only_grant),
        members:registryMembers,
        memberPermissions,
        chambers:chambers.data || [],
        config:(config.data || [])[0] || null,
        challenges:challenges.data || [],
        auditLogs:audit.data || [],
        decrees:decrees.data || []
      });
    }

    const body=req.body || {};
    const action=cleanString(body.action,40);
    if (!ACTIONS.has(action)) return json(res,400,{success:false,error:"Unknown authority operation."});

    if (action==="assign_rank") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may grant noble rank or title."});
      const targetId=cleanString(body.memberId,64);
      const rank=cleanString(body.rank,30);
      const titleCode=cleanString(body.titleCode,40);
      const reason=cleanString(body.reason,1000);
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || !RANKS.has(rank) || !titleCode) {
        return json(res,400,{success:false,error:"Select a valid member, rank and matching title."});
      }
      const result=await rpc("castle_assign_rank",{
        p_actor_id:identity.id,p_target_id:targetId,p_rank:rank,
        p_title_code:titleCode,p_reason:reason || null
      });
      return json(res,200,{success:true,result});
    }

    if (action==="set_permissions") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may grant or revoke castle permissions."});
      const targetId=cleanString(body.memberId,64);
      const reason=cleanString(body.reason,1000);
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || !Array.isArray(body.permissions) || body.permissions.length>40) {
        return json(res,400,{success:false,error:"Select a valid member and permission list."});
      }
      const permissions=[...new Set(body.permissions.map(x=>cleanString(x,80)))];
      if (permissions.some(x=>!PERMISSIONS.has(x))) return json(res,400,{success:false,error:"The permission list contains an unknown permission."});
      // The Empress title grants residence access to the Imperial Sanctum only.
      // Preserve that chamber permission when the Emperor edits separate admin grants.
      const targetProfile = await supabaseRequest(
        "member_world_profiles?select=title_code&member_id=eq." + encodeURIComponent(targetId) + "&limit=1"
      );
      if (targetProfile.data?.[0]?.title_code === "empress" && !permissions.includes("chamber.imperial")) {
        permissions.push("chamber.imperial");
      }
      const result=await rpc("castle_set_member_permissions",{
        p_actor_id:identity.id,p_target_id:targetId,p_permissions:permissions,p_reason:reason || null
      });
      return json(res,200,{success:true,result});
    }

    if (action==="set_chamber_visibility") {
      if (!sovereign && !await hasPermission(identity.id,"ADMIN_CHAMBERS")) {
        return json(res,403,{success:false,error:"ADMIN_CHAMBERS permission required."});
      }
      const chamberId=cleanString(body.chamberId,64);
      const visibility=cleanString(body.visibility,40);
      if (!/^[0-9a-f-]{36}$/i.test(chamberId) || !["PUBLIC","DISCOVERABLE_LOCKED"].includes(visibility)) {
        return json(res,400,{success:false,error:"Invalid chamber or visibility state."});
      }
      const result=await rpc("castle_set_chamber_visibility",{
        p_actor_id:identity.id,p_chamber_id:chamberId,p_visibility:visibility
      });
      return json(res,200,{success:true,result});
    }

    if (action==="update_member_name") {
      if (!sovereign && !await hasPermission(identity.id,"ADMIN_USERS")) return json(res,403,{success:false,error:"ADMIN_USERS permission required."});
      const targetId=cleanString(body.memberId,64);
      const displayName=cleanString(body.displayName,60);
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || !displayName) return json(res,400,{success:false,error:"Select a member and valid display name."});
      const result=await rpc("castle_update_member_display_name",{p_actor_id:identity.id,p_target_id:targetId,p_display_name:displayName});
      return json(res,200,{success:true,result});
    }

    if (action==="assign_chamber") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may assign member chambers."});
      const targetId=cleanString(body.memberId,64);
      const chamberName=cleanString(body.chamberName,80);
      const reason=cleanString(body.reason,1000);
      if (!/^[0-9a-f-]{36}$/i.test(targetId) || !chamberName) return json(res,400,{success:false,error:"Select a member and chamber name."});
      const result=await rpc("castle_assign_member_chamber",{
        p_actor_id:identity.id,p_target_id:targetId,p_chamber_name:chamberName,p_reason:reason || null
      });
      return json(res,200,{success:true,result});
    }

    if (action==="set_rank_capacity") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may configure rank capacity."});
      const rank=cleanString(body.rank,30), gender=cleanString(body.gender,20);
      const capacity=body.capacity===null ? null : Number(body.capacity);
      const enabled=body.enabled!==false;
      if (!RANKS.has(rank) || !["male","female","neutral"].includes(gender) ||
          (capacity!==null && (!Number.isInteger(capacity) || capacity<0))) {
        return json(res,400,{success:false,error:"Invalid rank capacity settings."});
      }
      const result=await rpc("castle_set_rank_capacity",{
        p_actor_id:identity.id,p_rank:rank,p_gender:gender,p_capacity:capacity,p_enabled:enabled
      });
      return json(res,200,{success:true,result});
    }

    if (action==="set_challenge_mode") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may change rank challenge policy."});
      const mode=cleanString(body.mode,30);
      if (!["OFF","EMPEROR_ONLY","APPROVAL_REQUIRED","AUTOMATIC"].includes(mode)) return json(res,400,{success:false,error:"Invalid rank challenge mode."});
      const result=await rpc("castle_set_rank_challenge_mode",{p_actor_id:identity.id,p_mode:mode});
      return json(res,200,{success:true,result});
    }

    if (action==="submit_rank_challenge") {
      const targetId=cleanString(body.targetMemberId,64) || identity.id;
      if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json(res,400,{success:false,error:"Invalid challenge target."});
      if (targetId!==identity.id && !sovereign) return json(res,403,{success:false,error:"Only the Emperor may submit a challenge for another member."});
      const rank=cleanString(body.targetRank,30);
      const reason=cleanString(body.reason,1000);
      if (!RANKS.has(rank) || rank==="Emperor") return json(res,400,{success:false,error:"The Emperor cannot be challenged or obtained through rank challenges."});
      const result=await rpc("castle_submit_rank_challenge",{
        p_actor_id:identity.id,p_target_member_id:targetId,p_target_rank:rank,p_reason:reason || null
      });
      return json(res,200,{success:true,result});
    }

    if (action==="review_rank_challenge") {
      if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may review rank challenges."});
      const challengeId=cleanString(body.challengeId,64);
      if (!/^[0-9a-f-]{36}$/i.test(challengeId) || typeof body.approve!=="boolean") return json(res,400,{success:false,error:"Invalid challenge review."});
      const result=await rpc("castle_review_rank_challenge",{
        p_actor_id:identity.id,p_challenge_id:challengeId,p_approve:body.approve,p_reason:cleanString(body.reason,1000) || null
      });
      return json(res,200,{success:true,result});
    }

    return json(res,400,{success:false,error:"Unsupported authority operation."});
  } catch (error) {
    const message=String(error?.message || "");
    if (/authority|required|permission|capacity|reserved|sovereign|emperor|founder|title does not match|disabled/i.test(message)) {
      return json(res,403,{success:false,error:message});
    }
    if (/not found|invalid|unknown/i.test(message)) return json(res,400,{success:false,error:message});
    console.error("Castle authority operation:",error);
    return json(res,503,{success:false,error:"The authority registry could not complete the operation."});
  }
}
