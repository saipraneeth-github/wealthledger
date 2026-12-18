import { identityMock, login } from "./google";
import { test, expect, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test("Google Sheets simulation: opt-in, publish, merge, conflict, changed preview and disconnect", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(120_000);
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const visit = (name: string) =>
    p.getByRole("link", { name, exact: true }).click();
  const income = p.getByLabel("Expected monthly income");
  const synced = p.getByText("Sync complete.", { exact: true });
  type Cell = string | boolean | number;
  type Row = { values: { userEnteredValue: Record<string, Cell> }[] };
  const grid = (rows: Row[]) =>
    rows.map((r) => r.values.map((c) => Object.values(c.userEnteredValue)[0]));
  let remote: Cell[][][] = [];
  let tabs: unknown[] = [];
  let writes = 0;

  let revoked = false;
  async function mockGoogle(page: Page) {
    await identityMock(page);
    await page.route("https://sheets.googleapis.com/**", async (route) => {
      if (revoked) return route.fulfill({ status: 401, json: {} });
      const req = route.request(),
        url = new URL(req.url());
      let json: unknown = {};
      if (url.pathname.endsWith("/spreadsheets")) {
        const { sheets } = req.postDataJSON();
        tabs = sheets.map((s: { properties: object }, sheetId: number) => ({
          properties: { ...s.properties, sheetId },
        }));
        remote = sheets.map((s: { data: { rowData: Row[] }[] }) =>
          grid(s.data[0].rowData),
        );
        json = { spreadsheetId: "synthetic-master-id" };
      } else if (url.pathname.endsWith("batchGet"))
        json = { valueRanges: remote.map((values) => ({ values })) };
      else if (url.pathname.endsWith("batchUpdate")) {
        writes++;
        for (const { updateCells } of req.postDataJSON().requests)
          if (updateCells.range)
            remote[updateCells.range.sheetId] = grid(updateCells.rows);
      } else {
        expect(url.searchParams.get("fields")).toContain("properties(title)");
        json = { properties: { title: "Renamed test ledger" }, sheets: tabs };
      }
      await route.fulfill({ json });
    });
  }
  await mockGoogle(p);
  await p.goto("/");
  await login(p);
  await button("Set up my blueprint").click();
  await income.fill("100000");
  const rent = p.getByLabel("Rent & housing");
  await rent.fill("22000");
  await visit("Data & sync");
  await expect(p.getByRole("heading", { name: "Google Sheets" })).toBeVisible();
  await button("Connect Google Sheets").click();
  p.once("dialog", (d) => d.accept());
  await button("Create master sheet").click();
  await expect(
    p.getByText("Master sheet created and populated."),
  ).toBeVisible();
  expect(remote).toHaveLength(6);
  expect(remote[1][0][8]).toBe(100000);
  const peer = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
  });
  try {
    await mockGoogle(peer);
    await peer.goto(p.url());
    const click = (name: string) =>
      peer.getByRole("button", { name, exact: true }).click();
    await login(peer);
    await click("Connect or restore data");
    await click("Connect Google Sheets");
    await peer
      .getByLabel("Existing sheet ID or URL")
      .fill("synthetic-master-id");
    await click("Compare & sync");
    await click("Confirm sync");
    await expect(
      peer.getByText("Sync complete.", { exact: true }),
    ).toBeVisible();
    await peer.getByRole("link", { name: "Blueprint", exact: true }).click();
    const peerIncome = peer.getByLabel("Expected monthly income");
    await expect(peerIncome).toHaveValue("100000");
    const phoneRent = peer.getByLabel("Rent & housing");
    await expect(phoneRent).toHaveValue("22000");
    await phoneRent.fill("23000");
    await p.bringToFront();
    await visit("Blueprint");
    await rent.fill("24000");
    await visit("Data & sync");
    await peer.bringToFront();
    await peer.getByRole("link", { name: "Data & sync", exact: true }).click();
    await click("Compare & sync");
    await expect(
      peer.getByRole("button", { name: "Keep sheet edits" }),
    ).toHaveCount(0);
    await click("Confirm sync");
    await expect(
      peer.getByText("Sync complete.", { exact: true }),
    ).toBeVisible();
    expect(remote[1][1][4]).toBe(23000);
    await p.bringToFront();
    await button("Compare & sync").click();
    await expect(button("Keep device edits")).toBeVisible();
    await expect(button("Confirm sync")).toHaveCount(0);
    const difference = p
      .locator("details")
      .filter({ hasText: "Rent & housing" });
    await difference.locator("summary").click();
    await expect(difference).toContainText(/Device .*24000/);
    await expect(difference).toContainText(/Sheet .*23000/);
    expect(writes).toBe(1);
    await button("Keep sheet edits").click();
    await button("Confirm sync").click();
    await expect(synced).toBeVisible();
    await visit("Blueprint");
    await expect(rent).toHaveValue("23000");
    await visit("Data & sync");
    await peer.bringToFront();
    await peer.getByRole("link", { name: "Blueprint", exact: true }).click();
    await peerIncome.fill("85000");
    await peer.getByRole("link", { name: "Data & sync", exact: true }).click();
    await click("Compare & sync");
    await click("Confirm sync");
    await expect(
      peer.getByText("Sync complete.", { exact: true }),
    ).toBeVisible();
    expect(remote[1][0][8]).toBe(85000);
    expect(writes).toBe(2);
  } finally {
    await peer.close();
  }
  await visit("Blueprint");
  await rent.fill("25000");
  await visit("Data & sync");
  await button("Compare & sync").click();
  await button("Confirm sync").click();
  await expect(synced).toBeVisible();
  expect(writes).toBe(3);
  expect(remote[1][1][4]).toBe(25000);
  await visit("Blueprint");
  await expect(income).toHaveValue("85000");
  await income.fill("80000");
  remote[1][0][8] = 65000;
  await visit("Data & sync");
  await button("Compare & sync").click();
  await button("Keep sheet edits").click();
  await expect(button("Confirm sync")).toBeVisible();
  remote[1][0][8] = 65500;
  await button("Confirm sync").click();
  await expect(p.getByRole("alert")).toContainText("changed since preview");
  expect(writes).toBe(3);
  await button("Compare & sync").click();
  await button("Keep sheet edits").click();
  await button("Confirm sync").click();
  await expect(synced).toBeVisible();
  await visit("Blueprint");
  await expect(income).toHaveValue("65500");
  await visit("Data & sync");
  revoked = true;
  await button("Compare & sync").click();
  await expect(p.getByRole("alert")).toContainText("Sign in again");
  expect(writes).toBe(3);
  await expect(button("Connect Google Sheets")).toHaveCount(0);
  await expect(p.locator(".connection")).toContainText("Renamed test ledger");
  revoked = false;
  await visit("Blueprint");
  await income.fill("66000");
  await visit("Data & sync");
  await button("Reauthorize & sync").click();
  await expect(button("Confirm sync")).toBeVisible();
  expect(writes).toBe(3);
  expect(remote[1][0][8]).toBe(65500);
  await button("Cancel").click();
  await expect(button("Compare & sync")).toBeVisible();
  await p.reload();
  await p
    .getByLabel("Device passphrase", { exact: true })
    .fill("test-device-pass");
  await button("Unlock workspace").click();
  await expect(p.locator(".connection")).toContainText("Renamed test ledger");
  await expect(button("Create master sheet")).toHaveCount(0);
  await expect(button("Disconnect sheet")).toBeHidden();
  expect(await p.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await p.screenshot({
    path: test.info().outputPath("linked.png"),
    scale: "css",
  });
  await button("Reauthorize & sync").click();
  await expect(button("Confirm sync")).toBeVisible();
  expect(writes).toBe(3);
  await button("Confirm sync").click();
  await expect(synced).toBeVisible();
  expect(writes).toBe(4);
  await p.getByText("Sheet settings", { exact: true }).click();
  await button("End Sheets session").click();
  await expect(button("Reauthorize & sync")).toBeVisible();
  await button("Disconnect sheet").click();
  await expect(p.getByText(/Disconnected. Your sheet remains/)).toBeVisible();
  expect(remote[1][0][8]).toBe(66000);
  await visit("Blueprint");
  await expect(income).toHaveValue("66000");
});
