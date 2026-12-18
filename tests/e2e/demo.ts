import { test as base } from "@playwright/test";
export { expect, type Page } from "@playwright/test";
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() =>
      sessionStorage.setItem("wealthledger.demo", "active"),
    );
    await use(page);
  },
});
