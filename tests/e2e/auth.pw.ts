import { test, expect } from "@playwright/test";
import { identityMock, login } from "./google";
test.use({ serviceWorkers: "block" });
test("Google workspace isolation, legacy data, mismatch, sign-out and demo", async ({
  page: p,
  context,
}) => {
  const user = await identityMock(p);
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await p.goto("/#transactions");
  await expect(button("Open demo workspace")).toBeVisible();
  expect(user.googleLoads).toBe(0);
  expect(await p.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await p.screenshot({
    path: test.info().outputPath("signin.png"),
    scale: "css",
    fullPage: true,
  });
  await p.evaluate(() => localStorage.setItem("monthlyIncome", "999"));
  user.wrongNonce = true;
  await login(p, true);
  await expect(p.getByRole("alert")).toContainText("Unable to verify");
  await expect(
    p.getByRole("heading", { name: "Bank transactions" }),
  ).toHaveCount(0);
  user.wrongNonce = false;
  await login(p);
  await button("Set up my blueprint").click();
  const income = p.getByLabel("Expected monthly income");
  await expect(income).toHaveValue("");
  await income.fill("61000");
  const rent = p.getByLabel("Rent & housing");
  await rent.fill("17000");
  await rent.blur();
  await p.getByRole("link", { name: "Data & sync", exact: true }).click();
  user.sheetAccount = "beta";
  await button("Connect Google Sheets").click();
  await expect(p.getByRole("alert")).toContainText("same Google account");
  await expect(button("Create master sheet")).toHaveCount(0);
  const peer = await context.newPage();
  await identityMock(peer);
  await peer.goto("/");
  await login(peer);
  await expect(peer.getByLabel("Expected monthly income")).toHaveValue("61000");
  await expect(peer.getByLabel("Rent & housing")).toHaveValue("17000");
  await p.bringToFront();
  await button("Workspace account").click();
  await button("Sign out and switch account").click();
  await expect(button("Open demo workspace")).toBeVisible();
  await expect(
    peer.getByRole("button", { name: "Open demo workspace" }),
  ).toBeVisible();
  await peer.close();
  user.sub = "beta";
  await login(p);
  await button("Set up my blueprint").click();
  await expect(income).toHaveValue("");
  await expect(rent).toHaveValue("");
  await income.fill("82000");
  const googleLoads = user.googleLoads;
  await p.reload();
  await expect(button("Unlock workspace")).toBeVisible();
  await expect(income).toHaveCount(0);
  await p
    .getByLabel("Device passphrase", { exact: true })
    .fill("test-device-pass");
  await button("Unlock workspace").click();
  await expect(income).toHaveValue("82000");
  expect(user.googleLoads).toBe(googleLoads);
  await p.reload();
  await button("Back to sign-in").click();
  await expect(button("Open demo workspace")).toBeVisible();
  await button("Open demo workspace").click();
  await expect(income).toHaveValue("");
  await button("Workspace account").click();
  await button("Exit demo").click();
  await expect(button("Open demo workspace")).toBeVisible();
  user.sub = "alpha";
  await login(p);
  await expect(income).toHaveValue("61000");
  await expect(rent).toHaveValue("17000");
  expect(await p.evaluate(() => localStorage.getItem("monthlyIncome"))).toBe(
    "999",
  );
});
