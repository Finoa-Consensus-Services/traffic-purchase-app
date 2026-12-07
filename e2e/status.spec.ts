import { expect, test } from "@playwright/test";

test("an unknown address shows the not-found page", async ({ page }) => {
  const response = await page.goto("/this-page-does-not-exist");
  expect(response?.status()).toBe(404);

  await expect(page.getByRole("note")).toContainText("Devnet: testing only");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(main.getByText("That address is not part of Validator Traffic.")).toBeVisible();
  await expect(main.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  await expect(main.getByRole("link", { name: "Open app" })).toHaveAttribute("href", "/buy");

  await main.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/this-page-does-not-exist");
  await page.getByRole("main").getByRole("link", { name: "Open app" }).click();
  await expect(page).toHaveURL(/\/buy$/);
  await expect(page.getByRole("button", { name: "Find" })).toBeVisible();
});

test("the buy page still loads", async ({ page }) => {
  const response = await page.goto("/buy");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("button", { name: "Find" })).toBeVisible();
});
