import { expect, test } from "@playwright/test";

test("the public entrance presents the Dark Castle Gate and Signet threshold", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /netherworld castle/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /approach the signet portal/i })).toHaveAttribute("href", "/realm");
});

test("the Signet account access page explains when Supabase is not configured", async ({ page }) => {
  await page.goto("/realm");
  await expect(page.getByRole("heading", { name: /secure sign in/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Account service unavailable" })).toBeVisible();
  await expect(page.getByText(/configure the supabase project url and publishable key/i)).toBeVisible();
});

test("an unauthenticated visitor cannot enter the castle directory", async ({ page }) => {
  await page.goto("/castle");
  await expect(page).toHaveURL(/\/realm$/);
  await expect(page.getByRole("heading", { name: /secure sign in/i })).toBeVisible();
});

test("a direct Imperial Sanctum URL cannot bypass the Signet Portal", async ({ page }) => {
  await page.goto("/castle/locations/THIRD_IMPERIAL_SANCTUM");
  await expect(page).toHaveURL(/\/realm$/);
  await expect(page.getByRole("heading", { name: /secure sign in/i })).toBeVisible();
});

test("the founder bootstrap endpoint remains closed until its server secret is configured", async ({ request, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:3174").origin;
  const response = await request.post("/api/bootstrap/emperor/register", {
    headers: {
      origin,
      "content-type": "application/json",
    },
    data: {
      bootstrapKey: "not-the-founder-secret",
      password: "not-a-real-founder-password",
    },
  });

  expect(response.status()).toBe(503);
  await expect(response.json()).resolves.toMatchObject({
    error: "Founder setup is not configured. Contact the deployment administrator.",
  });
});

test("the founder bootstrap route does not accept GET requests", async ({ request }) => {
  const response = await request.get("/api/bootstrap/emperor/register");
  expect(response.status()).toBe(405);
});

test("the Signet account page fits a narrow mobile viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/realm");
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});
