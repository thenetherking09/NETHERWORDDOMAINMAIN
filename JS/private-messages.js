const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const iterations = 310000;

let identity = null;
let cryptoState = null;
let activeRecipient = null;
let conversation = null;
let dbPromise = null;

function setStatus(message, error = false) {
  const node = $("private-message-status");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("error", error);
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function openKeyDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open("netherworld-private-correspondence", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys", { keyPath:"memberId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open the local key vault."));
  });
  return dbPromise;
}

async function readLocalBundle(memberId) {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", "readonly");
    const request = tx.objectStore("keys").get(memberId);
    request.onsuccess = () => resolve(request.result?.bundle || null);
    request.onerror = () => reject(request.error);
  });
}

async function saveLocalBundle(memberId, bundle) {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", "readwrite");
    tx.objectStore("keys").put({ memberId, bundle, updatedAt:new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save the encrypted key backup locally."));
  });
}

async function removeLocalBundle(memberId) {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", "readwrite");
    tx.objectStore("keys").delete(memberId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deriveWrappingKey(passphrase, salt) {
  const material = await crypto.subtle.importKey(
    "raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name:"PBKDF2", salt, iterations, hash:"SHA-256" },
    material,
    { name:"AES-GCM", length:256 },
    false,
    ["encrypt","decrypt"]
  );
}

async function createEncryptedBundle(passphrase) {
  const pair = await crypto.subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" },
    true,
    ["deriveBits"]
  );
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicSpki = await crypto.subtle.exportKey("spki", pair.publicKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await deriveWrappingKey(passphrase, salt);
  const encryptedPrivateKey = await crypto.subtle.encrypt(
    { name:"AES-GCM", iv },
    wrappingKey,
    encoder.encode(JSON.stringify(privateJwk))
  );
  return {
    format:"netherworld-e2ee-key-v1",
    version:1,
    algorithm:"ECDH-P256",
    publicKey:toBase64(publicSpki),
    salt:toBase64(salt),
    iv:toBase64(iv),
    encryptedPrivateKey:toBase64(encryptedPrivateKey)
  };
}

async function unlockBundle(bundle, passphrase) {
  if (!bundle || bundle.format !== "netherworld-e2ee-key-v1" || bundle.version !== 1) {
    throw new Error("This is not a supported Netherworld private-key backup.");
  }
  const wrappingKey = await deriveWrappingKey(passphrase, fromBase64(bundle.salt));
  let privateJwk;
  try {
    const clear = await crypto.subtle.decrypt(
      { name:"AES-GCM", iv:fromBase64(bundle.iv) },
      wrappingKey,
      fromBase64(bundle.encryptedPrivateKey)
    );
    privateJwk = JSON.parse(decoder.decode(clear));
  } catch {
    throw new Error("That passphrase did not unlock this private key.");
  }
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name:"ECDH", namedCurve:"P-256" },
    false,
    ["deriveBits"]
  );
  const publicKey = await crypto.subtle.importKey(
    "spki",
    fromBase64(bundle.publicKey),
    { name:"ECDH", namedCurve:"P-256" },
    false,
    []
  );
  return { privateKey, publicKey, publicKeyText:bundle.publicKey };
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials:"same-origin",
    cache:"no-store",
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Private correspondence could not be completed.");
  return data;
}

async function getKeyStatus() {
  return api("/api/private-messages?mode=key_status");
}

async function registerPublicKey(publicKey) {
  return api("/api/private-messages", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ action:"register_key", publicKey })
  });
}

async function unlockOrCreateKey() {
  if (!identity?.id) throw new Error("Bind your Signet before setting up private correspondence.");
  const passphrase = $("private-key-passphrase").value;
  if (passphrase.length < 12) throw new Error("Use a passphrase with at least 12 characters.");
  setStatus("Unlocking your local encryption vault…");

  const [bundle, serverKey] = await Promise.all([
    readLocalBundle(identity.id),
    getKeyStatus()
  ]);

  let localBundle = bundle;
  if (!localBundle && serverKey.keyReady) {
    throw new Error("This Signet already has an encryption key. Import its encrypted key backup; creating a replacement would make earlier messages unreadable.");
  }

  if (!localBundle) {
    localBundle = await createEncryptedBundle(passphrase);
    const registration = await registerPublicKey(localBundle.publicKey);
    localBundle.keyVersion = registration.keyVersion || 1;
    await saveLocalBundle(identity.id, localBundle);
  } else {
    if (serverKey.keyReady && serverKey.publicKey !== localBundle.publicKey) {
      throw new Error("This device's key does not match the key registered to your Signet. Import the matching encrypted backup.");
    }
    const unlocked = await unlockBundle(localBundle, passphrase);
    const registration = await registerPublicKey(localBundle.publicKey);
    localBundle.keyVersion = registration.keyVersion || localBundle.keyVersion || 1;
    await saveLocalBundle(identity.id, localBundle);
    cryptoState = unlocked;
  }

  if (!cryptoState) cryptoState = await unlockBundle(localBundle, passphrase);
  $("private-key-passphrase").value = "";
  $("private-key-export").disabled = false;
  $("private-message-open").disabled = false;
  await loadDirectory();
  setStatus("Private encryption is unlocked on this device. Your private key never leaves the browser.");
}

async function deriveConversationAesKey(privateKey, peerPublicKeyText, conversationKey) {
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

async function loadDirectory() {
  const data = await api("/api/private-messages?mode=directory");
  const select = $("private-message-recipient");
  const selected = select.value;
  select.replaceChildren(new Option("Choose a castle member…", ""));
  for (const member of data.directory || []) {
    select.add(new Option(member.displayName, member.id));
  }
  if (selected && [...select.options].some(option => option.value === selected)) select.value = selected;
}

function showEmptyThread(message) {
  const thread = $("private-message-thread");
  thread.replaceChildren();
  const p = document.createElement("p");
  p.className = "empty-state";
  p.textContent = message;
  thread.append(p);
}

async function decryptMessage(message, conversationKey) {
  const mine = message.sender_id === identity.id;
  const peerPublicKey = mine ? message.recipient_public_key : message.sender_public_key;
  const aesKey = await deriveConversationAesKey(
    cryptoState.privateKey,
    peerPublicKey,
    conversationKey
  );
  const clear = await crypto.subtle.decrypt(
    { name:"AES-GCM", iv:fromBase64(message.iv) },
    aesKey,
    fromBase64(message.ciphertext)
  );
  return decoder.decode(clear);
}

async function loadConversation() {
  const recipientId = $("private-message-recipient").value;
  if (!recipientId) {
    showEmptyThread("Choose a member to open a private channel.");
    return;
  }
  if (!cryptoState) {
    setStatus("Unlock your private key before opening messages.", true);
    return;
  }

  activeRecipient = recipientId;
  $("private-message-open").disabled = true;
  $("private-message-send").disabled = true;
  $("private-message-compose").disabled = true;
  showEmptyThread("Opening the sealed correspondence…");

  try {
    conversation = await api("/api/private-messages?with=" + encodeURIComponent(recipientId));
    const thread = $("private-message-thread");
    thread.replaceChildren();

    if (!conversation.peerKey) {
      showEmptyThread("This member has not registered a private encryption key yet. They must set up Private Correspondence before you can exchange messages.");
      setStatus("Your key is ready. The selected member still needs to set up encryption.");
      return;
    }

    if (!(conversation.messages || []).length) {
      showEmptyThread("No messages yet. Your private correspondence is ready.");
    } else {
      for (const message of conversation.messages) {
        const bubble = document.createElement("article");
        bubble.className = "private-message-bubble" + (message.sender_id === identity.id ? " own" : "");
        const header = document.createElement("small");
        header.textContent = (message.sender_id === identity.id ? "YOU" : conversation.recipient.displayName) +
          " · " + new Date(message.created_at).toLocaleString();
        const body = document.createElement("p");
        try {
          body.textContent = await decryptMessage(message, conversation.conversationKey);
        } catch {
          body.textContent = "Unable to decrypt this message with the private key available on this device.";
        }
        bubble.append(header, body);
        thread.append(bubble);
      }
    }

    $("private-message-compose").disabled = false;
    $("private-message-send").disabled = false;
    setStatus("End-to-end encrypted channel open. Only the two member devices holding the matching private keys can read message contents.");
    thread.scrollTop = thread.scrollHeight;
  } catch (error) {
    showEmptyThread(error.message);
    setStatus(error.message, true);
  } finally {
    $("private-message-open").disabled = false;
  }
}

async function sendPrivateMessage(event) {
  event.preventDefault();
  const content = $("private-message-compose").value.trim();
  if (!content || !cryptoState || !conversation?.peerKey || !activeRecipient) return;
  if (content.length > 4000) {
    setStatus("Messages are limited to 4,000 characters.", true);
    return;
  }

  const sendButton = $("private-message-send");
  sendButton.disabled = true;
  try {
    const aesKey = await deriveConversationAesKey(
      cryptoState.privateKey,
      conversation.peerKey.publicKey,
      conversation.conversationKey
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name:"AES-GCM", iv },
      aesKey,
      encoder.encode(content)
    );
    await api("/api/private-messages", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({
        action:"send",
        recipientId:activeRecipient,
        iv:toBase64(iv),
        ciphertext:toBase64(encrypted)
      })
    });
    $("private-message-compose").value = "";
    await loadConversation();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    sendButton.disabled = false;
  }
}

function exportEncryptedBackup() {
  if (!identity?.id) return;
  readLocalBundle(identity.id).then(bundle => {
    if (!bundle) throw new Error("No encrypted key backup is available.");
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "netherworld-private-key-backup.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus("Encrypted key backup exported. Keep it separate from your passphrase.");
  }).catch(error => setStatus(error.message, true));
}

async function importEncryptedBackup(event) {
  const file = event.target.files?.[0];
  if (!file || !identity?.id) return;
  try {
    if (file.size > 20000) throw new Error("The selected key backup file is too large.");
    const bundle = JSON.parse(await file.text());
    if (bundle?.format !== "netherworld-e2ee-key-v1" || bundle?.version !== 1) {
      throw new Error("This is not a supported Netherworld key backup.");
    }
    const serverKey = await getKeyStatus();
    if (serverKey.keyReady && serverKey.publicKey !== bundle.publicKey) {
      throw new Error("This backup does not match the encryption key currently registered to your Signet.");
    }
    await saveLocalBundle(identity.id, bundle);
    setStatus("Encrypted backup imported. Enter its passphrase and unlock it.");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    event.target.value = "";
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  if (!$("private-message-thread")) return;

  $("private-key-unlock")?.addEventListener("click", async () => {
    const button = $("private-key-unlock");
    button.disabled = true;
    try {
      await unlockOrCreateKey();
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  $("private-key-export")?.addEventListener("click", exportEncryptedBackup);
  $("private-key-import")?.addEventListener("change", importEncryptedBackup);
  $("private-message-open")?.addEventListener("click", loadConversation);
  $("private-message-form")?.addEventListener("submit", sendPrivateMessage);
  $("private-message-recipient")?.addEventListener("change", () => {
    activeRecipient = null;
    conversation = null;
    $("private-message-compose").disabled = true;
    $("private-message-send").disabled = true;
    showEmptyThread("Open the selected member's private channel.");
  });

  try {
    const authResponse = await fetch("/api/identity", { credentials:"same-origin", cache:"no-store" });
    const authData = await authResponse.json().catch(() => ({}));
    identity = authData.identity || null;
    if (!authResponse.ok || !identity?.id) {
      setStatus("Bind your Signet before opening private correspondence.", true);
      return;
    }
    const [serverKey, localBundle] = await Promise.all([
      getKeyStatus(),
      readLocalBundle(identity.id)
    ]);
    if (serverKey.keyReady && (!localBundle || localBundle.publicKey !== serverKey.publicKey)) {
      setStatus("An encryption key is already registered to this Signet. Import its encrypted key backup to use existing conversations.");
    } else {
      setStatus("Set up a private key with a strong passphrase, or unlock your existing key.");
    }
    await loadDirectory();
  } catch (error) {
    setStatus(error.message, true);
  }
});
