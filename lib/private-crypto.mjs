const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fromBase64(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function deriveConversationAesKey(privateKey, peerPublicKeyText, conversationKey) {
  if (!privateKey || typeof peerPublicKeyText !== "string" || !conversationKey) {
    throw new TypeError("A private key, peer public key and conversation identifier are required.");
  }
  const peerPublicKey = await crypto.subtle.importKey(
    "spki",
    fromBase64(peerPublicKeyText),
    { name:"ECDH", namedCurve:"P-256" },
    false,
    []
  );
  const sharedSecret = await crypto.subtle.deriveBits(
    { name:"ECDH", public:peerPublicKey },
    privateKey,
    256
  );
  const hkdfMaterial = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name:"HKDF",
      hash:"SHA-256",
      salt:encoder.encode(conversationKey),
      info:encoder.encode("netherworld-castle-private-message-v1")
    },
    hkdfMaterial,
    { name:"AES-GCM", length:256 },
    false,
    ["encrypt","decrypt"]
  );
}

export async function encryptPrivateMessage(privateKey, peerPublicKeyText, conversationKey, plaintext) {
  const key = await deriveConversationAesKey(privateKey, peerPublicKeyText, conversationKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name:"AES-GCM", iv },
    key,
    encoder.encode(String(plaintext))
  );
  return { iv:toBase64(iv), ciphertext:toBase64(ciphertext) };
}

export async function decryptPrivateMessage(privateKey, peerPublicKeyText, conversationKey, iv, ciphertext) {
  const key = await deriveConversationAesKey(privateKey, peerPublicKeyText, conversationKey);
  const clear = await crypto.subtle.decrypt(
    { name:"AES-GCM", iv:fromBase64(iv) },
    key,
    fromBase64(ciphertext)
  );
  return decoder.decode(clear);
}
