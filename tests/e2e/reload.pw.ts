import { test, expect } from "@playwright/test";
import { identityMock, login } from "./google";

test("Hard refresh of the installed app returns to the locked workspace", async ({
  page,
  context,
}) => {
  const identity = await identityMock(page);
  await page.goto("/");
  await login(page);
  await page.getByRole("button", { name: "Connect or restore data" }).click();
  await expect(page.getByRole("heading", { name: "Data & sync" })).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const loads = identity.googleLoads;
  const client = await context.newCDPSession(page);
  await client.send("Page.reload", { ignoreCache: true });
  const unlock = page.getByRole("button", { name: "Unlock workspace" });
  await expect(unlock).toBeVisible();
  await expect(page.getByText("alpha@example.test")).toHaveCount(0);
  await page.getByLabel("Device passphrase", { exact: true }).fill("test-device-pass");
  await unlock.click();
  await expect(page.getByRole("heading", { name: "Data & sync" })).toBeVisible();
  expect(identity.googleLoads).toBe(loads);
  await client.detach();
});
