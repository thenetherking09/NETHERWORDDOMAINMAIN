const list = document.getElementById("castle-notifications-list");
const count = document.getElementById("castle-notification-count");
const readAll = document.getElementById("castle-notifications-read-all");

function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

async function request(method = "GET", body) {
  const response = await fetch("/api/castle-notifications", {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "The Royal Messenger is unavailable.");
  return data;
}

async function load() {
  if (!list) return;
  try {
    const data = await request();
    const notifications = Array.isArray(data.notifications) ? data.notifications : [];
    if (count) count.textContent = String(data.unreadCount || 0) + " UNREAD";
    list.replaceChildren();
    if (!notifications.length) {
      list.append(node("p", "No royal messages or notifications have arrived.", "castle-notification-empty"));
      return;
    }
    notifications.forEach(notification => {
      const card = node("article", undefined, "castle-notification-item" + (notification.read_at ? " is-read" : " is-unread"));
      card.append(node("strong", notification.title || "Castle Notification"));
      card.append(node("p", notification.message || ""));
      card.append(node("small", new Date(notification.created_at).toLocaleString()));
      list.append(card);
    });
  } catch (error) {
    list.replaceChildren(node("p", error.message, "castle-notification-error"));
  }
}

readAll?.addEventListener("click", async () => {
  readAll.disabled = true;
  try {
    await request("PATCH", { notificationId: null });
    await load();
  } catch (error) {
    if (list) list.prepend(node("p", error.message, "castle-notification-error"));
  } finally {
    readAll.disabled = false;
  }
});

load();
