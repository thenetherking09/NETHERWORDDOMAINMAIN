import { GALLERY_VAULTS } from "/lib/realm-rules.mjs";

const $ = (id) => document.getElementById(id);
const ADMIN_PERMISSIONS = [
  "ADMIN_USERS","ADMIN_GALLERY","ADMIN_ORACLE","ADMIN_COMMUNITY",
  "ADMIN_CHAMBERS","ADMIN_BROADCAST","ADMIN_STATISTICS","ADMIN_MODERATION","ADMIN_SYSTEM"
];

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) throw new Error(data.error || "The Castle registry could not complete the request.");
  return data;
}

function renderCorridors() {
  const grid = $("corridor-grid");
  grid.replaceChildren();
  // GALLERY_VAULTS is the canonical ten-corridor source shared with Gallery.
  GALLERY_VAULTS.forEach((vault, index) => {
    const link = node("a", "corridor-card" + (vault.key === "HallOfFame" ? " hof" : ""));
    link.href = "/HTML/gallery.html?vault=" + encodeURIComponent(vault.key);
    link.style.setProperty("--corridor-dark", vault.color);
    link.style.setProperty("--corridor-accent", vault.accent);
    link.setAttribute("aria-label", "Enter corridor " + (index + 1) + ": " + vault.label);
    link.append(
      node("span", "corridor-number", "CORRIDOR " + vault.numeral),
      node("span", "corridor-name", vault.label),
      node("span", "corridor-enter", vault.key === "HallOfFame" ? "ENTER THE HONOURS ARCHIVE →" : "ENTER ARCHIVE →")
    );
    grid.append(link);
  });
  $("gallery-status").textContent = "All " + GALLERY_VAULTS.length + " official corridors are linked to the live Gallery archive.";
}

function renderStaffCard(npc) {
  const card = node("article", "staff-card");
  const role = String(npc.metadata?.role || npc.faction || "Castle Household").replaceAll("_", " ");
  const location = String(npc.location || "castle").replaceAll("_", " ");
  card.append(node("div", "staff-meta", role + " · " + location));
  card.append(node("h3", "", npc.name || "Castle Attendant"));
  card.append(node("p", "staff-description", npc.description || "A member of the castle household."));
  const dialogue = node("p", "staff-dialogue", "The attendant awaits your words.");
  dialogue.setAttribute("aria-live", "polite");
  card.append(dialogue);
  const actions = node("div", "staff-actions");
  const labels = { talk: "SPEAK", help: "ASK FOR HELP", navigate: "GET DIRECTIONS" };
  (Array.isArray(npc.available_actions) ? npc.available_actions : ["talk"]).forEach(action => {
    if (!labels[action]) return;
    const button = node("button", "", labels[action]);
    button.type = "button";
    button.addEventListener("click", async () => {
      actions.querySelectorAll("button").forEach(item => { item.disabled = true; });
      try {
        const data = await request("/api/castle-staff", {
          method: "POST",
          body: JSON.stringify({
            action: "interact",
            location: npc.location,
            npcId: npc.id,
            interaction: action
          })
        });
        const result = data.result;
        dialogue.textContent = typeof result === "string"
          ? result
          : result?.message || result?.dialogue || result?.directions || "The attendant has acknowledged your request.";
      } catch (error) {
        dialogue.textContent = error.message;
      } finally {
        actions.querySelectorAll("button").forEach(item => { item.disabled = false; });
      }
    });
    actions.append(button);
  });
  card.append(actions);
  return card;
}

async function loadStaff() {
  const root = $("staff-list");
  try {
    const data = await request("/api/castle-staff");
    root.replaceChildren();
    if (!Array.isArray(data.npcs) || !data.npcs.length) {
      root.append(node("p", "upper-status", "No household staff are currently listed for the areas permitted to this Signet. Bind your Signet and return to consult the registry."));
      return;
    }
    data.npcs.forEach(npc => root.append(renderStaffCard(npc)));
  } catch (error) {
    root.replaceChildren(node("p", "upper-status", error.message));
  }
}

function renderPermissionControls(data) {
  const memberSelect = $("permission-member");
  const permissionGrid = $("permission-grid");
  memberSelect.replaceChildren(new Option("Choose a member…", ""));
  (data.members || []).forEach(member => {
    const name = member.display_name || member.profile?.display_name || "Castle Member";
    const rank = member.profile?.rank || "Commoner";
    memberSelect.add(new Option(name + " · " + rank, member.id));
  });

  ADMIN_PERMISSIONS.forEach(permission => {
    const label = node("label", "", permission);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = permission;
    label.prepend(input);
    permissionGrid.append(label);
  });

  const sync = () => {
    const selected = new Set((data.memberPermissions || [])
      .filter(row => row.member_id === memberSelect.value)
      .map(row => row.permission));
    permissionGrid.querySelectorAll("input").forEach(input => { input.checked = selected.has(input.value); });
  };
  memberSelect.addEventListener("change", sync);
  sync();

  $("save-permissions").addEventListener("click", async () => {
    const memberId = memberSelect.value;
    const status = $("permission-status");
    if (!memberId) { status.textContent = "Choose a member first."; return; }
    const permissions = [...permissionGrid.querySelectorAll("input:checked")].map(input => input.value);
    const button = $("save-permissions");
    button.disabled = true;
    status.textContent = "Sealing the permission decree…";
    try {
      await request("/api/castle-authority", {
        method: "POST",
        body: JSON.stringify({
          action: "set_permissions",
          memberId,
          permissions,
          reason: $("permission-reason").value.trim()
        })
      });
      status.textContent = "Delegated permissions updated and recorded by the authority registry.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

function initDecree() {
  $("publish-decree").addEventListener("click", async () => {
    const title = $("decree-title").value.trim();
    const body = $("decree-body").value.trim();
    const status = $("decree-status");
    if (!title || !body) { status.textContent = "Enter both a title and proclamation."; return; }
    const button = $("publish-decree");
    button.disabled = true;
    status.textContent = "Sending the proclamation to the Grand Hall archive…";
    try {
      const result = await request("/api/admin/broadcast", {
        method: "POST",
        body: JSON.stringify({ message: title + "\n\n" + body })
      });
      status.textContent = result.message || "The decree has been published to the Castle archive.";
      $("decree-title").value = "";
      $("decree-body").value = "";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function loadSanctum() {
  const section = $("sanctum");
  try {
    const data = await request("/api/castle-authority");
    if (!data.authority?.isSovereign) return;
    section.hidden = false;
    $("sanctum-nav").hidden = false;
    renderPermissionControls(data);
    initDecree();
  } catch (error) {
    // A 403 is expected for all non-sovereign members. Do not expose a disabled
    // imitation control room or infer access from rank/title in the browser.
    section.hidden = true;
    $("sanctum-nav").hidden = true;
    console.info("Imperial Sanctum remains sealed:", error.message);
  }
}

renderCorridors();
loadStaff();
loadSanctum();
