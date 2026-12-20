import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 3173;
const host = "127.0.0.1";
const baseUrl = `http://${host}:${port}`;
const bootstrapSecret = "ci-only-founder-bootstrap-secret-32-characters-minimum";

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
      NETHER_EMPEROR_BOOTSTRAP_KEY: bootstrapSecret,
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
  assert.equal(entrance.status, 200, "The Signet Threshold must render before Supabase is connected.");
  const entranceHtml = await entrance.text();
  assert.match(entranceHtml, /Bind Your/);
  assert.match(entranceHtml, /Signet name/);
  assert.match(entranceHtml, /signet-account-name/);
  assert.match(entranceHtml, /Enter the Signet name and password you registered with/);

  const directory = await fetch(`${baseUrl}/castle`, { redirect: "manual" });
  assert.equal(directory.status, 307, "The protected directory must redirect an unauthenticated visitor.");
  assert.equal(redirectPath(directory), "/realm");

  const imperialSanctum = await fetch(
    `${baseUrl}/castle/locations/THIRD_IMPERIAL_SANCTUM`,
    { redirect: "manual" },
  );
  assert.equal(imperialSanctum.status, 307, "A direct Imperial Sanctum URL must not bypass the Signet Portal.");
  assert.equal(redirectPath(imperialSanctum), "/realm");

  const invalidConfirmation = await fetch(
    `${baseUrl}/auth/callback?next=https%3A%2F%2Fevil.example`,
    { redirect: "manual" },
  );
  assert.equal(invalidConfirmation.status, 307, "An invalid email confirmation must return to the Signet Portal.");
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
  assert.equal(unsupportedBootstrapMethod.status, 405, "The one-time sovereign bootstrap must not expose a GET route.");

  const signetAlone = await fetch(`${baseUrl}/api/bootstrap/emperor/register`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      bootstrapKey: "not-the-founder-secret",
      password: "not-a-real-founder-password",
    }),
  });
  assert.equal(signetAlone.status, 403, "An invalid founder bootstrap key must never grant sovereign authority.");

  const retiredBootstrapRoute = await fetch(`${baseUrl}/api/bootstrap/emperor`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({ signet: "NETHERWORLD DOMAIN EMPEROR" }),
  });
  assert.equal(retiredBootstrapRoute.status, 404, "The obsolete Emperor bootstrap route must remain unavailable.");

  process.stdout.write("Castle HTTP smoke tests passed: entrance, protected directory, callback guard, retired Telegram sign-in, authenticated-only Telegram linking, current bootstrap route, invalid founder key and retired legacy route.\n");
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
