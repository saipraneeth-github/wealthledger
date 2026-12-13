import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { Ledger, calculate, budget, type Transaction } from "./db";

test("six stores and first-run categories persist across reopen", async () => {
  const db = new Ledger("test-seed");
  expect(db.tables).toHaveLength(6);
  expect(await db.planned_budgets.count()).toBe(19);
  await db.planned_budgets.delete("0-0-0");
  db.close();
  await db.open();
  expect(await db.planned_budgets.count()).toBe(18);
  await db.delete();
});
test("unique transaction hashes", async () => {
  const db = new Ledger("test-hash");
  const row = { id: "1", dedupe_hash: "same" } as Transaction;
  await db.transactions.add(row);
  await expect(db.transactions.add({ ...row, id: "2" })).rejects.toMatchObject({
    name: "ConstraintError",
  });
  await db.delete();
});
test("frequency conversion", () => {
  const row = { ...budget(1, "Insurance"), planned_amount: 12000 };
  expect(calculate(row).monthly_equivalent).toBe(1000);
  expect(calculate({ ...row, frequency: "quarterly" }).monthly_equivalent).toBe(
    4000,
  );
});
