const root = document.getElementById("castle-chamber-access");
const invitationsRoot = document.getElementById("castle-chamber-invitations");
const registryRoot = document.getElementById("castle-chamber-registry");

function el(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

async function request(method = "GET", body) {
  const response = await fetch("/api/castle-chambers", {
    method, credentials: "same-origin", cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "The chamber registry is unavailable.");
  return data;
}

async function respond(invitationId, accept) {
  try {
    await request("POST", { action: "respond_invitation", invitationId, accept });
    await load();
  } catch (error) {
    invitationsRoot?.prepend(el("p", error.message, "castle-notification-error"));
  }
}

async function inviteMember(chamberId, memberId, button) {
  button.disabled = true;
  try {
    await request("POST", { action: "invite", chamberId, memberId });
    button.textContent = "INVITATION SENT";
  } catch (error) {
    button.textContent = error.message;
    button.disabled = false;
  }
}

async function setVisibility(chamberId, visibility) {
  try {
    await request("POST", { action: "set_visibility", chamberId, visibility });
    await load();
  } catch (error) {
    registryRoot?.prepend(el("p", error.message, "castle-notification-error"));
  }
}

async function load() {
  if (!root) return;
  try {
    const data = await request();
    invitationsRoot.replaceChildren();
    if (!data.invitations?.length) {
      invitationsRoot.append(el("p", "No pending chamber invitations."));
    } else {
      data.invitations.forEach(invitation => {
        const card = el("article", undefined, "castle-family-link");
        card.append(el("strong", invitation.chamberName || "Castle Chamber"));
        card.append(el("span", "INVITATION · " + new Date(invitation.created_at).toLocaleDateString()));
        const accept = el("button", "ACCEPT");
        const decline = el("button", "DECLINE");
        accept.type = decline.type = "button";
        accept.addEventListener("click", () => respond(invitation.id, true));
        decline.addEventListener("click", () => respond(invitation.id, false));
        card.append(accept, decline);
        invitationsRoot.append(card);
      });
    }

    registryRoot.replaceChildren();
    const own = data.ownChamber;
    if (own) {
      const ownCard = el("article", undefined, "castle-family-link");
      ownCard.append(el("strong", "YOUR CHAMBER · " + own.display_name));
      ownCard.append(el("span", "BASEMENT B1 · " + own.visibility_state));
      const visibility = document.createElement("select");
      ["DISCOVERABLE_LOCKED", "PUBLIC"].forEach(value => {
        const option = document.createElement("option");
        option.value = value; option.textContent = value.replace("_", " ");
        visibility.append(option);
      });
      visibility.value = own.visibility_state;
      const save = el("button", "SAVE VISIBILITY");
      save.type = "button";
      save.addEventListener("click", () => setVisibility(own.id, visibility.value));
      ownCard.append(visibility, save);
      registryRoot.append(ownCard);

      const accessHeading = el("h4", "INVITED SIGNETS");
      registryRoot.append(accessHeading);
      if (!data.ownAccessList?.length) registryRoot.append(el("p", "No members currently have explicit chamber access."));
      data.ownAccessList?.forEach(access => {
        const row = el("article", undefined, "castle-family-link");
        row.append(el("strong", access.member?.displayName || access.member?.signet || "Member"));
        const level = document.createElement("select");
        ["VISITOR","EDITOR","STEWARD"].forEach(value => {
          const option = document.createElement("option");
          option.value = value; option.textContent = value; level.append(option);
        });
        level.value = access.access_level;
        const saveLevel = el("button", "SAVE ROLE");
        saveLevel.type = "button";
        saveLevel.addEventListener("click", async () => {
          saveLevel.disabled = true;
          try {
            await request("POST", {action:"set_access_level",chamberId:own.id,memberId:access.member_id,accessLevel:level.value});
            saveLevel.textContent = "SAVED";
          } catch (error) {
            saveLevel.textContent = error.message;
          } finally { saveLevel.disabled = false; }
        });
        const revoke = el("button", "REVOKE ACCESS");
        revoke.type = "button";
        revoke.addEventListener("click", async () => {
          revoke.disabled = true;
          try {
            await request("POST", {action:"revoke_access",chamberId:own.id,memberId:access.member_id});
            await load();
          } catch (error) {
            revoke.textContent = error.message;
            revoke.disabled = false;
          }
        });
        row.append(level, saveLevel, revoke);
        registryRoot.append(row);
      });

      const inviteForm = document.createElement("form");
      inviteForm.className = "collection-form";
      const search = document.createElement("input");
      search.maxLength = 60; search.placeholder = "Search a Signet to invite…"; search.required = true;
      const searchButton = el("button", "FIND SIGNET"); searchButton.type = "submit";
      inviteForm.append(search, searchButton);
      const results = el("div", undefined, "collections-list");
      inviteForm.addEventListener("submit", async event => {
        event.preventDefault();
        results.replaceChildren(el("p", "Searching Signet Registry…"));
        try {
          const response = await fetch("/api/castle-family?search=" + encodeURIComponent(search.value.trim()), {credentials:"same-origin",cache:"no-store"});
          const found = await response.json().catch(() => ({}));
          if (!response.ok || !found.success) throw new Error(found.error || "Signet search failed.");
          results.replaceChildren();
          if (!found.members?.length) results.append(el("p", "No matching active Signets."));
          found.members?.forEach(member => {
            const row = el("article", undefined, "castle-family-link");
            row.append(el("strong", member.displayName || member.signet));
            const send = el("button", "INVITE TO CHAMBER"); send.type = "button";
            send.addEventListener("click", () => inviteMember(own.id, member.id, send));
            row.append(send); results.append(row);
          });
        } catch (error) { results.replaceChildren(el("p", error.message, "castle-notification-error")); }
      });
      registryRoot.append(inviteForm, results);
    } else {
      registryRoot.append(el("p", "Choose your personal Chamber of Souls above to manage its visibility and invitations."));
    }

    const publicHeading = el("h4", "DISCOVERABLE CASTLE CHAMBERS");
    registryRoot.append(publicHeading);
    (data.chambers || []).forEach(chamber => {
      if (chamber.owner_id === data.identity?.id) return;
      const row = el("p", chamber.display_name + " · FLOOR " + chamber.floor_number + " · " + chamber.visibility_state + (chamber.canEnter ? " · ACCESS GRANTED" : " · SEALED"));
      registryRoot.append(row);
    });
  } catch (error) {
    registryRoot?.replaceChildren(el("p", error.message, "castle-notification-error"));
  }
}

load();
