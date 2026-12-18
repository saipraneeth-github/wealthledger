import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { identityMock, login } from "./google";

test("Convert a previous personal workspace without losing its plan or sheet", async ({
  page,
}) => {
  test.setTimeout(90000);
  await identityMock(page);
  await page.goto("/");
  const name =
    "WealthLedger.v2." +
    createHash("sha256").update("google:alpha").digest("hex");
  await page.addScriptTag({ path: "node_modules/dexie/dist/dexie.js" });
  await page.evaluate(async (name) => {
    const Dexie = (
      window as unknown as { Dexie: typeof import("dexie").default }
    ).Dexie;
    const db = new Dexie(name);
    db.version(1).stores({
      accounts: "id,type,updated_at",
      planned_budgets: "id,category,type,frequency",
      transactions:
        "id,&dedupe_hash,account_id,txn_date,[account_id+txn_date],category,bucket,linked_investment_id",
      categorization_rules: "id,match_keyword",
      investments: "id,asset_class,last_updated",
      investment_logs: "id,investment_id,bank_txn_id,txn_date",
    });
    await db
      .table("planned_budgets")
      .add({
        id: "0-0-0",
        category: "Rent & housing",
        type: "expense",
        frequency: "monthly",
        planned_amount: 21000,
        monthly_equivalent: 21000,
        notes: "private test",
      });
    db.close();
    localStorage.setItem(name + ".monthlyIncome", "90500");
    localStorage.setItem(name + ".introduced", "1");
    localStorage.setItem(
      name + ".wealthledger.sync.sheet",
      "synthetic-master-id",
    );
    localStorage.setItem(name + ".wealthledger.sync.title", "Migration check");
  }, name);
  await login(page);
  await expect(page.getByLabel("Expected monthly income")).toHaveValue("90500");
  await expect(page.getByLabel("Rent & housing")).toHaveValue("21000");
  await page.getByRole("link", { name: "Data & sync", exact: true }).click();
  await expect(page.locator(".connection")).toContainText("Migration check");
  await expect(
    page.getByRole("button", { name: "Reauthorize & sync" }),
  ).toBeVisible();
  const stored = await page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
    });
    const row = await new Promise<unknown>((resolve) => {
      const r = db
        .transaction("planned_budgets")
        .objectStore("planned_budgets")
        .get("0-0-0");
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return { row, preferences: JSON.stringify(localStorage) };
  }, name);
  expect(stored.row).toMatchObject({ box: expect.stringMatching(/^WL1\./) });
  expect(JSON.stringify(stored.row)).not.toMatch(/private test|Rent & housing/);
  expect(stored.preferences).not.toMatch(/synthetic-master-id|Migration check/);
});
