import { expect, test } from "@playwright/test";

test("the Signet Threshold renders before the Supabase connection is configured", async ({ page }) => {
  await page.goto("/realm");
  await expect(page.getByRole("heading", { name: /the signet threshold/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Portal connection required" })).toBeVisible();
  await expect(page.getByText("SIGNET PORTAL · AWAITING CONNECTION")).toBeVisible();
});

test("an unauthenticated visitor cannot enter the castle directory", async ({ page }) => {
  await page.goto("/castle");
  await expect(page).toHaveURL(/\/realm$/);
  await expect(page.getByRole("heading", { name: /the signet threshold/i })).toBeVisible();
});

test("a direct Imperial Sanctum URL cannot bypass the Signet Portal", async ({ page }) => {
  await page.goto("/castle/locations/THIRD_IMPERIAL_SANCTUM");
  await expect(page).toHaveURL(/\/realm$/);
  await expect(page.getByRole("heading", { name: /the signet threshold/i })).toBeVisible();
});

test("the public Emperor signet cannot replace the founder bootstrap secret", async ({ request }) => {
  const response = await request.post("/api/bootstrap/emperor/register", {
    headers: {
      origin: "http://127.0.0.1:3174",
      "content-type": "application/json",
    },
    data: {
      signet: "NETHERWORLD DOMAIN EMPEROR",
      bootstrapKey: "not-the-founder-secret",
    },
  });

  expect(response.status()).toBe(403);
  await expect(response.json()).resolves.toMatchObject({
    error: "Founder credentials could not be verified.",
  });
});

test("the founder bootstrap route does not accept GET requests", async ({ request }) => {
  const response = await request.get("/api/bootstrap/emperor/register");
  expect(response.status()).toBe(405);
});

test("the Signet Threshold fits a narrow mobile viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/realm");
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});
