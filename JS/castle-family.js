const searchForm = document.getElementById("castle-family-search-form");
const searchInput = document.getElementById("castle-family-search");
const searchResults = document.getElementById("castle-family-search-results");
const relationshipSelect = document.getElementById("castle-family-relationship");
const linksRoot = document.getElementById("castle-family-links");

let currentMemberId = null;
let searchMembers = [];

function el(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

async function request(method = "GET", body, search = "") {
  const url = "/api/castle-family" + (search ? "?search=" + encodeURIComponent(search) : "");
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "The family registry is unavailable.");
  return data;
}

function memberName(member) {
  return member?.displayName || member?.signet || "Castle Member";
}

async function loadLinks() {
  if (!linksRoot) return;
  try {
    const data = await request();
    linksRoot.replaceChildren();
    if (!data.links?.length) {
      linksRoot.append(el("p", "No family or partner connections have been recorded yet."));
      return;
    }
    data.links.forEach(link => {
      const incoming = link.related_member_id === currentMemberId;
      const other = incoming ? link.member : link.relatedMember;
      const card = el("article", undefined, "castle-family-link");
      card.append(el("strong", memberName(other)));
      card.append(el("span", String(link.relationship || "family").toUpperCase() + " · " + String(link.status || "").toUpperCase()));
      if (link.status === "pending" && incoming) {
        const accept = el("button", "ACCEPT REQUEST");
        const decline = el("button", "DECLINE");
        accept.type = decline.type = "button";
        accept.addEventListener("click", () => respond(link.id, true));
        decline.addEventListener("click", () => respond(link.id, false));
        card.append(accept, decline);
      } else if (link.status === "accepted") {
        const end = el("button", "END CONNECTION");
        end.type = "button";
        end.addEventListener("click", () => endLink(link.id));
        card.append(end);
      } else if (link.status === "pending") {
        card.append(el("small", "Awaiting the other member's response."));
      }
      linksRoot.append(card);
    });
  } catch (error) {
    linksRoot.replaceChildren(el("p", error.message, "castle-notification-error"));
  }
}

async function respond(linkId, accept) {
  try {
    await request("POST", { action: "respond", linkId, accept });
    await loadLinks();
  } catch (error) {
    linksRoot?.prepend(el("p", error.message, "castle-notification-error"));
  }
}

async function endLink(linkId) {
  try {
    await request("POST", { action: "end", linkId });
    await loadLinks();
  } catch (error) {
    linksRoot?.prepend(el("p", error.message, "castle-notification-error"));
  }
}

searchForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const term = searchInput?.value.trim() || "";
  if (!term || !searchResults) return;
  searchResults.replaceChildren(el("p", "Searching the Signet Registry…"));
  try {
    const data = await request("GET", undefined, term);
    searchMembers = data.members || [];
    searchResults.replaceChildren();
    if (!searchMembers.length) {
      searchResults.append(el("p", "No matching active Signets were found."));
      return;
    }
    searchMembers.forEach(member => {
      const row = el("article", undefined, "castle-family-link");
      row.append(el("strong", memberName(member)));
      row.append(el("small", member.signet || ""));
      const send = el("button", "REQUEST CONNECTION");
      send.type = "button";
      send.addEventListener("click", async () => {
        send.disabled = true;
        try {
          await request("POST", {
            action: "request",
            relatedMemberId: member.id,
            relationship: relationshipSelect?.value || "family"
          });
          send.textContent = "REQUEST SENT";
          await loadLinks();
        } catch (error) {
          send.disabled = false;
          send.textContent = error.message;
        }
      });
      row.append(send);
      searchResults.append(row);
    });
  } catch (error) {
    searchResults.replaceChildren(el("p", error.message, "castle-notification-error"));
  }
});

async function initialize() {
  if (!linksRoot) return;
  try {
    const response = await fetch("/api/identity", { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    currentMemberId = data.identity?.id || null;
    await loadLinks();
  } catch (error) {
    linksRoot.replaceChildren(el("p", error.message, "castle-notification-error"));
  }
}
initialize();
