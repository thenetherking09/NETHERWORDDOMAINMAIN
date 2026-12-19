import { createPublicKey } from "node:crypto";
import {
  supabaseRequest,
  json,
  methodNotAllowed,
  cleanString,
  consumeRateLimit,
  getClientIp
} from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function conversationKey(a, b) {
  return [String(a), String(b)].sort().join(":");
}

async function loadMemberKey(memberId) {
  const result = await supabaseRequest(
    "castle_member_encryption_keys?select=member_id,public_key,key_version,algorithm&member_id=eq." +
    encodeURIComponent(memberId) + "&limit=1"
  );
  return Array.isArray(result.data) ? result.data[0] || null : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");
  if (!sameOrigin(req)) return json(res, 403, { success:false, error:"Cross-origin request denied." });
  if (req.method !== "GET" && req.method !== "POST") return methodNotAllowed(res, ["GET","POST"]);

  let identity;
  try { identity = await loadWorldIdentity(req); }
  catch (error) {
    console.error("Private correspondence identity:", error);
    return json(res, 503, { success:false, error:"The Signet Registry is temporarily unavailable." });
  }
  if (!identity) return json(res, 401, { success:false, error:"Bind your Signet before opening private correspondence." });

  try {
    if (req.method === "GET") {
      const url = new URL(req.url || "/", "https://" + (req.headers.host || "localhost"));
      const mode = cleanString(url.searchParams.get("mode"), 20);
      if (mode === "key_status") {
        const ownKey = await loadMemberKey(identity.id);
        return json(res, 200, {
          success:true,
          keyReady:Boolean(ownKey),
          publicKey:ownKey?.public_key || null,
          keyVersion:ownKey?.key_version || null,
          algorithm:ownKey?.algorithm || null
        });
      }

      if (mode === "directory") {
        const result = await supabaseRequest(
          "members?select=id,display_name&status=eq.active&is_banned=eq.false&order=display_name.asc&limit=1000"
        );
        const directory = (result.data || [])
          .filter(member => member.id !== identity.id)
          .map(member => ({
            id: member.id,
            displayName: member.display_name || "Castle Member"
          }));
        return json(res, 200, { success:true, memberId:identity.id, directory });
      }

      const recipientId = cleanString(url.searchParams.get("with"), 64);
      if (!UUID.test(recipientId) || recipientId === identity.id) {
        return json(res, 400, { success:false, error:"Choose a valid castle member." });
      }

      const recipientResult = await supabaseRequest(
        "members?select=id,display_name,status,is_banned&id=eq." +
        encodeURIComponent(recipientId) + "&status=eq.active&is_banned=eq.false&limit=1"
      );
      const recipient = recipientResult.data?.[0];
      if (!recipient) return json(res, 404, { success:false, error:"That member is not available for private correspondence." });

      const key = conversationKey(identity.id, recipientId);
      const [ownKey, peerKey, messages] = await Promise.all([
        loadMemberKey(identity.id),
        loadMemberKey(recipientId),
        supabaseRequest(
          "castle_private_messages?select=id,sender_id,recipient_id,iv,ciphertext,sender_public_key,recipient_public_key,sender_key_version,recipient_key_version,created_at,read_at&conversation_key=eq." +
          encodeURIComponent(key) + "&order=created_at.asc&limit=200"
        )
      ]);

      await supabaseRequest(
        "castle_private_messages?conversation_key=eq." + encodeURIComponent(key) +
        "&recipient_id=eq." + encodeURIComponent(identity.id) + "&read_at=is.null",
        {
          method:"PATCH",
          headers:{ Prefer:"return=minimal" },
          body:JSON.stringify({ read_at:new Date().toISOString() })
        }
      ).catch(() => {});

      return json(res, 200, {
        success:true,
        conversationKey:key,
        memberId:identity.id,
        recipient:{
          id:recipient.id,
          displayName:recipient.display_name || "Castle Member"
        },
        ownKeyReady:Boolean(ownKey),
        peerKey:peerKey ? {
          publicKey:peerKey.public_key,
          keyVersion:peerKey.key_version,
          algorithm:peerKey.algorithm
        } : null,
        messages:messages.data || []
      });
    }

    if (!await consumeRateLimit("private-messages:" + identity.id + ":" + getClientIp(req), 60, 40)) {
      return json(res, 429, { success:false, error:"Please pause before sending more private messages." }, { "Retry-After":"60" });
    }

    const body = req.body || {};
    const action = cleanString(body.action, 30);

    if (action === "register_key") {
      const publicKey = String(body.publicKey || "");
      if (publicKey.length < 80 || publicKey.length > 1024 || !BASE64.test(publicKey)) {
        return json(res, 400, { success:false, error:"The public encryption key is invalid." });
      }
      const decoded = Buffer.from(publicKey, "base64");
      if (decoded.length < 65 || decoded.length > 512) {
        return json(res, 400, { success:false, error:"The public encryption key has an invalid size." });
      }
      try {
        const keyObject = createPublicKey({ key:decoded, format:"der", type:"spki" });
        if (keyObject.asymmetricKeyType !== "ec" ||
            keyObject.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
          return json(res, 400, { success:false, error:"Only ECDH P-256 public keys are supported." });
        }
      } catch {
        return json(res, 400, { success:false, error:"The public encryption key is not a valid P-256 key." });
      }

      const existing = await loadMemberKey(identity.id);
      if (existing?.public_key === publicKey) {
        return json(res, 200, { success:true, keyVersion:existing.key_version, unchanged:true });
      }
      if (existing) {
        return json(res, 409, {
          success:false,
          error:"An encryption key is already registered for this Signet. Import its encrypted key backup; key replacement is disabled to protect existing conversations."
        });
      }
      const saved = await supabaseRequest(
        "castle_member_encryption_keys",
        {
          method:"POST",
          headers:{ Prefer:"return=representation" },
          body:JSON.stringify({
            member_id:identity.id,
            public_key:publicKey,
            key_version:1,
            algorithm:"ECDH-P256",
            created_at:new Date().toISOString(),
            updated_at:new Date().toISOString()
          })
        }
      );
      return json(res, 200, { success:true, keyVersion:saved.data?.[0]?.key_version || 1 });
    }

    if (action === "send") {
      const recipientId = cleanString(body.recipientId, 64);
      const iv = String(body.iv || "");
      const ciphertext = String(body.ciphertext || "");
      if (!UUID.test(recipientId) || recipientId === identity.id) {
        return json(res, 400, { success:false, error:"Choose a valid recipient." });
      }
      if (!BASE64.test(iv) || Buffer.from(iv,"base64").length !== 12) {
        return json(res, 400, { success:false, error:"The encrypted message nonce is invalid." });
      }
      if (!BASE64.test(ciphertext) || Buffer.from(ciphertext,"base64").length < 16 || Buffer.from(ciphertext,"base64").length > 65536) {
        return json(res, 400, { success:false, error:"The encrypted message is empty or too large." });
      }

      const recipientResult = await supabaseRequest(
        "members?select=id,status,is_banned&id=eq." + encodeURIComponent(recipientId) +
        "&status=eq.active&is_banned=eq.false&limit=1"
      );
      if (!recipientResult.data?.[0]) {
        return json(res, 404, { success:false, error:"That member is not available for private correspondence." });
      }

      const [senderKey, recipientKey] = await Promise.all([
        loadMemberKey(identity.id),
        loadMemberKey(recipientId)
      ]);
      if (!senderKey || !recipientKey) {
        return json(res, 409, { success:false, error:"Both members must set up private encryption before sending messages." });
      }
      if (senderKey.algorithm !== "ECDH-P256" || recipientKey.algorithm !== "ECDH-P256") {
        return json(res, 409, { success:false, error:"The member encryption keys use an unsupported algorithm." });
      }

      const participants = [identity.id, recipientId].sort();
      const saved = await supabaseRequest("castle_private_messages", {
        method:"POST",
        headers:{ Prefer:"return=representation" },
        body:JSON.stringify({
          conversation_key:participants.join(":"),
          participant_low:participants[0],
          participant_high:participants[1],
          sender_id:identity.id,
          recipient_id:recipientId,
          sender_key_version:senderKey.key_version,
          recipient_key_version:recipientKey.key_version,
          sender_public_key:senderKey.public_key,
          recipient_public_key:recipientKey.public_key,
          iv,
          ciphertext
        })
      });
      const row = saved.data?.[0];
      return json(res, 201, {
        success:true,
        message:row ? {
          id:row.id,
          senderId:row.sender_id,
          recipientId:row.recipient_id,
          createdAt:row.created_at
        } : null
      });
    }

    return json(res, 400, { success:false, error:"Unknown private correspondence action." });
  } catch (error) {
    console.error("Private correspondence error:", error);
    return json(res, 503, { success:false, error:"Private correspondence is temporarily unavailable." });
  }
}
