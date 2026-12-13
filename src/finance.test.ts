import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { budget, Ledger, type Transaction } from "./db";
import { plan, balances, saveAccount, removeAccount } from "./finance";

test("annual and quarterly bills are apportioned without rounding each bill", () => {
  const annual = { ...budget(1, "Fees"), planned_amount: 100 };
  const quarterly = {
    ...budget(1, "Service"),
    frequency: "quarterly" as const,
    planned_amount: 1,
  };
  const investment = { ...budget(2, "Fund"), planned_amount: 0.01 };
  const result = plan([annual, quarterly, investment], 10);
  expect(result).toEqual({
    totals: [0, 8.67, 0.01],
    used: 8.68,
    left: 1.32,
    annualLeft: 15.88,
  });
  expect(plan([investment], 0).left).toBe(-0.01);
});
test("mixed balances and duplicate protection across edits", async () => {
  const db = new Ledger("test-accounts");
  try {
    const draft = {
      name: " Daily  bank ",
      type: "bank" as const,
      opening_balance: 1000.25,
    };
    const id = await saveAccount(db, draft);
    await expect(
      saveAccount(db, { ...draft, name: "daily bank" }),
    ).rejects.toThrow("already in use");
    await expect(
      saveAccount(db, { ...draft, opening_balance: 0.005 }),
    ).rejects.toThrow("valid amount");
    await saveAccount(db, {
      name: "Wallet",
      type: "wallet",
      opening_balance: 10.1,
    });
    await saveAccount(db, {
      name: "Card",
      type: "credit_card",
      opening_balance: -100.35,
    });
    expect(balances(await db.accounts.toArray())).toEqual({
      cash: 1010.35,
      owed: 100.35,
      net: 910,
    });
    const original = await db.accounts.get(id);
    if (!original) throw Error("Missing account");
    await saveAccount(db, { ...draft, name: "New bank" }, original);
    await expect(removeAccount(db, original)).rejects.toThrow("changed");
    const updated = await db.accounts.get(id);
    if (!updated) throw Error("Missing updated account");
    await db.transactions.add({
      id: "1",
      account_id: id,
      dedupe_hash: "a",
    } as Transaction);
    await expect(removeAccount(db, updated)).rejects.toThrow(
      "has transactions",
    );
    await db.transactions.delete("1");
    await removeAccount(db, updated);
    expect(await db.accounts.count()).toBe(2);
  } finally {
    await db.delete();
  }
});
