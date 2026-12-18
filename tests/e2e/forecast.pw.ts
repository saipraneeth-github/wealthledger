import { test, expect } from "./demo";
test("forecast compares a pay break and persists locally offline", async ({
  page,
}) => {
  await page.goto("/#blueprint");
  await page.getByLabel("Expected monthly income").fill("100000");
  await page.getByRole("link", { name: "Forecast", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Financial forecast" }),
  ).toBeVisible();
  await page.getByLabel("Years", { exact: true }).fill("1");
  await page.getByLabel("Months without pay").fill("13");
  await expect(page.getByText("Exceeds the forecast period.")).toBeVisible();
  await page.getByLabel("Months without pay").fill("2");
  await expect(page.getByText(/₹2,00,000 behind/)).toBeVisible();
  await page.getByLabel("Net worth goal today (₹)").fill("1000000");
  await expect(page.getByText(/Target of ₹10,50,000/)).toBeVisible();
  await page.getByRole("button", { name: "Save assumptions" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText(/₹2,00,000 behind/)).toBeVisible();
  await page.getByLabel("Chart measure").selectOption("cash");
  await page.getByText(/Monthly breakdown/).click();
  await expect(page.getByRole("row")).toHaveCount(14);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByText("Same outcome")).toBeVisible();
});
