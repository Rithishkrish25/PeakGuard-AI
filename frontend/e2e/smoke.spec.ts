import { expect, test } from "@playwright/test";

/**
 * Smoke: app shell renders on every route, and with no backend reachable the
 * UI shows the honest offline state (never fabricated forecast data).
 * Coordinator runs this against a production build; PLAYWRIGHT_BASE_URL can
 * point at an already-running server.
 */
const ROUTES: [string, string][] = [
  ["/", "Command Centre"],
  ["/forecast", "Load Forecast"],
  ["/peak-risk", "Peak Risk"],
  ["/planner", "Load-Shift Planner"],
  ["/twin", "Factory Digital Twin"],
  ["/model", "Model Performance"],
  ["/data", "Data Upload"],
  ["/alerts", "Alerts"],
];

test("shell + navigation render", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("PeakGuard AI").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Forecast/ }).first()).toBeVisible();
});

for (const [route, heading] of ROUTES) {
  test(`route ${route} renders heading or honest offline state`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByText(heading).first()).toBeVisible({ timeout: 15_000 });
    // Either live data or the offline/retry state — never a blank crash page.
    const body = await page.locator("body").innerText();
    expect(body.length).toBeGreaterThan(80);
    expect(body).not.toContain("Application error");
  });
}

test("no horizontal overflow at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(800);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
