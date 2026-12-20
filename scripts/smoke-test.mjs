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
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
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
  assert.match(await entrance.text(), /Portal connection required/);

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

  const invalidTelegramIdentity = await fetch(`${baseUrl}/api/auth/telegram`, {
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
  assert.equal(invalidTelegramIdentity.status, 401, "An unsigned Telegram identity must never create a castle session.");

  const unsupportedMethod = await fetch(`${baseUrl}/api/bootstrap/emperor`, {
    method: "GET",
    redirect: "manual",
  });
  assert.equal(unsupportedMethod.status, 405, "The one-time sovereign bootstrap must not expose a GET route.");

  const signetAlone = await fetch(`${baseUrl}/api/bootstrap/emperor`, {
    method: "POST",
    headers: {
      origin: baseUrl,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      signet: "NETHERWORLD DOMAIN EMPEROR",
      bootstrapKey: "not-the-founder-secret",
    }),
  });
  assert.equal(signetAlone.status, 403, "The public Emperor signet alone must never grant sovereign authority.");

  process.stdout.write("Castle HTTP smoke tests passed: entrance, protected directory, direct-room guard, method restriction and founder secret gate.\n");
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
