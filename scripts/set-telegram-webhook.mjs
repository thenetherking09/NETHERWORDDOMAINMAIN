const token = process.env.TELEGRAM_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const origin = process.env.NEXT_PUBLIC_SITE_URL;

if (!token || !secret || !origin) {
  throw new Error("Set TELEGRAM_TOKEN, TELEGRAM_WEBHOOK_SECRET and NEXT_PUBLIC_SITE_URL before running this script.");
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  throw new Error("TELEGRAM_WEBHOOK_SECRET must contain only letters, numbers, underscores or hyphens.");
}

const url = new URL("/api/telegram/webhook", origin).toString();
const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url,
    secret_token: secret,
    allowed_updates: ["message", "channel_post"],
    drop_pending_updates: false,
  }),
});
const result = await response.json();
if (!response.ok || !result.ok) {
  throw new Error(`Telegram setWebhook failed: ${result.description ?? response.status}`);
}
console.log(`Telegram webhook configured: ${url}`);
