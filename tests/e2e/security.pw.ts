import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { identityMock, login } from "./google";

test("Protected workspace: encrypted backup, offline unlock and inactivity lock", async ({
  page: p,
  context,
}) => {
  test.setTimeout(120000);
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const field = (name: string) => p.getByLabel(name, { exact: true });
  const go = (name: string) =>
    p.getByRole("link", { name, exact: true }).click();
  await identityMock(p);
  await p.clock.install();
  await p.goto("/");
  await login(p);
  await button("Set up my blueprint").click();
  await field("Expected monthly income").fill("73129");
  await field("Rent & housing").fill("24317");
  await go("Forecast");
  await field("Net worth goal today (₹)").fill("934571");
  await button("Save assumptions").click();
  await expect(p.getByText("Saved on this device.")).toBeVisible();
  const saved = await p.evaluate(() => {
    const key = Object.keys(localStorage).find(k=>k.endsWith(".forecast.v1"));
    return key && localStorage.getItem(key);
  });
  expect(saved).toMatch(/^WL1\./);
  expect(saved).not.toContain("934571");
  await go("Data & sync");
  await button("Encrypted backup").click();
  await field("Backup passphrase").fill("backup test phrase");
  await field("Confirm backup passphrase").fill("backup test phrase");
  const event = p.waitForEvent("download");
  await button("Download encrypted backup").click();
  const bytes = await readFile(await (await event).path());
  expect(bytes.toString()).not.toMatch(
    /planned_budgets|Rent & housing|backup test phrase/,
  );
  expect(JSON.parse(bytes.toString()).format).toBe("WealthLedger/encrypted/1");
  const preferences = await p.evaluate(() => Object.entries(localStorage));
  expect(
    preferences.find(([key]) => key.endsWith(".monthlyIncome"))?.[1],
  ).toMatch(/^WL1\./);
  expect(JSON.stringify(preferences)).not.toContain("alpha@example.test");
  await go("Blueprint");
  await field("Expected monthly income").fill("45000");
  await go("Data & sync");
  await p
    .locator('input[type="file"][aria-label="Backup file"]')
    .setInputFiles({
      name: "test.json",
      buffer: bytes,
      mimeType: "application/json",
    });
  await field("Backup passphrase").fill("wrong passphrase");
  await button("Preview backup").click();
  await expect(p.getByRole("alert")).toContainText("Unable to open");
  await field("Backup passphrase").fill("backup test phrase");
  await button("Preview backup").click();
  await button("Replace local data").click();
  await expect(p.getByText("Backup restored.", { exact: true })).toBeVisible();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await button("Workspace account").click();
  await button("Lock now").click();
  const offline = p.getByRole("button", { name: /Unlock offline/ });
  await expect(offline).toBeVisible();
  await context.setOffline(true);
  await p.reload();
  await offline.click();
  await field("Device passphrase").fill("wrong password");
  await button("Unlock workspace").click();
  await expect(p.getByRole("alert")).toContainText("Could not unlock");
  await field("Device passphrase").fill("test-device-pass");
  await button("Unlock workspace").click();
  await expect(field("Expected monthly income")).toHaveValue("73129");
  await expect(field("Rent & housing")).toHaveValue("24317");
  await go("Forecast");
  await expect(field("Net worth goal today (₹)")).toHaveValue("934571");
  await go("Data & sync");
  await expect(button("Connect Google Sheets")).toHaveCount(0);
  await expect(p.getByText(/Local unlock/)).toBeVisible();
  expect(await p.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await p.clock.fastForward(301000);
  await expect(offline).toBeVisible();
  await expect(field("Expected monthly income")).toHaveCount(0);
});
