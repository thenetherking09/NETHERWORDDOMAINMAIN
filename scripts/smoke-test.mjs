import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 3173;
const host = "127.0.0.1";
const baseUrl = `http://${host}:${port}`;

const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", String(port)],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: host,
      NEXT_PUBLIC_SITE_URL: baseUrl,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "ci-only-anon-key",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SECRET_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      TELEGRAM_TOKEN: "ci-only-telegram-bot-token",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js server exited early.\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${baseUrl}/realm`);
      if (response.status === 200) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Next.js server did not become ready.\n${serverOutput}`);
}

function redirectPath(response) {
  const location = response.headers.get("location");
  assert.ok(location, "Expected a redirect Location header.");
  return new URL(location, baseUrl).pathname;
}

async function run() {
  await waitForServer();

  const entrance = await fetch(`${baseUrl}/realm`);
  assert.equal(entrance.status, 200, "The Signet account page must render before Supabase is connected.");
  const entranceHtml = await entrance.text();
  assert.match(entranceHtml, /Your account\./);
  assert.match(entranceHtml, /Signet name/);
  assert.match(entranceHtml, /signet-account-name/);
  assert.match(entranceHtml, /Enter the Signet name and password you registered with/);

  const directory = await fetch(`${baseUrl}/castle`, { redirect: "manual" });
  assert.equal(directory.status, 307, "A protected legacy route must redirect an unauthenticated visitor.");
  assert.equal(redirectPath(directory), "/workspace", "The retired castle directory must route members to the new Landing page.");
  const protectedLanding = await fetch(`${baseUrl}${redirectPath(directory)}`, { redirect: "manual" });
  assert.equal(protectedLanding.status, 307, "The new Landing page must still require an authenticated member.");
  assert.equal(redirectPath(protectedLanding), "/realm");

  const restrictedRoute = await fetch(
    `${baseUrl}/castle/locations/THIRD_IMPERIAL_SANCTUM`,
    { redirect: "manual" },
  );
  assert.equal(restrictedRoute.status, 307, "A protected legacy URL must not bypass the Signet Portal.");
  assert.equal(redirectPath(restrictedRoute), "/workspace", "Retired castle locations must route through the new member Landing page.");
  const protectedLegacyDestination = await fetch(`${baseUrl}${redirectPath(restrictedRoute)}`, { redirect: "manual" });
  assert.equal(protectedLegacyDestination.status, 307, "A legacy destination must not bypass member authentication.");
  assert.equal(redirectPath(protectedLegacyDestination), "/realm");

  const invalidConfirmation = await fetch(
    `${baseUrl}/auth/callback?next=https%3A%2F%2Fevil.example`,
    { redirect: "manual" },
  );
  assert.equal(invalidConfirmation.status, 307, "An invalid auth confirmation must return to the Signet account page.");
  assert.equal(redirectPath(invalidConfirmation), "/realm", "The auth callback must never redirect to an external next URL.");

  const retiredTelegramSignIn = await fetch(`${baseUrl}/api/auth/telegram`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      id: 12345,
      first_name: "CI Visitor",
      auth_date: Math.floor(Date.now() / 1000),
      hash: "a".repeat(64),
    }),
  });
  assert.equal(retiredTelegramSignIn.status, 404, "Telegram must not be a standalone sign-in method; only optional authenticated account linking is supported.");

  const optionalTelegramLink = await fetch(`${baseUrl}/api/auth/telegram/link`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: 12345, first_name: "CI Visitor" }),
  });
  assert.ok(
    [401, 503].includes(optionalTelegramLink.status),
    "Telegram linking must reject unauthenticated requests and fail closed if the Signet session service is unavailable.",
  );

  const unsupportedBootstrapMethod = await fetch(`${baseUrl}/api/bootstrap/emperor/register`, {
    method: "GET",
    redirect: "manual",
  });
  assert.equal(unsupportedBootstrapMethod.status, 405, "The retired bootstrap endpoint must not expose a GET route.");

  const retiredBootstrap = await fetch(`${baseUrl}/api/bootstrap/emperor/register`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({ signet: "NETHERWORLD DOMAIN EMPEROR" }),
  });
  assert.equal(retiredBootstrap.status, 410, "The retired founder bootstrap endpoint must permanently reject account creation.");

  process.stdout.write("HTTP smoke tests passed: Signet page, protected legacy routes, callback redirect guard, Telegram account linking, retired Telegram sign-in and permanently retired founder bootstrap.\n");
}

try {
  await run();
} finally {
  server.kill("SIGTERM");
  if (server.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => server.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  if (server.exitCode === null) server.kill("SIGKILL");
}
