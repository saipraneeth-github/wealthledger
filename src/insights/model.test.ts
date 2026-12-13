import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { budget, Ledger, type Transaction } from "../db";
import { overview, portfolioSummary, shift, today, type Data } from "./model";
import { saveHolding, markValues, removeHolding } from "./holdings";

const base: Data = {
  transactions: [],
  accounts: [],
  holdings: [],
  logs: [],
  budgets: [],
};
function txn(
  bucket: Transaction["bucket"],
  category: string,
  amount: number,
  txn_date = "2026-02-12",
): Transaction {
  return {
    account_id: "a",
    amount: Math.abs(amount),
    category,
    bucket,
    txn_date,
    type: amount < 0 ? "debit" : "credit",
    is_verified: true,
    id: crypto.randomUUID(),
    notes: "",
    raw_description: "",
    clean_merchant: "",
    linked_investment_id: null,
    dedupe_hash: "",
  };
}
test("cash flow distinguishes transfers, refunds, overspending and zero targets", () => {
  const data = {
    ...base,
    budgets: [
      { ...budget(0, "Food"), planned_amount: 100 },
      { ...budget(1, "Insurance"), planned_amount: 1200 },
      { ...budget(2, "Index"), planned_amount: 50 },
    ],
    transactions: [
      txn("income", "Salary", 1000),
      txn("expense", "FOOD", -130.99),
      txn("expense", "Food", 10.99),
      txn("self_transfer", "", -100),
      txn("self_transfer", "", 100),
      txn("investment", "Index", -50),
      txn("expense", "Other", -10),
      txn("expense", "Insurance", -90),
      txn("expense", "Insurance", -50, "2026-01-16"),
      txn("expense", "Insurance", -50, "2025-12-01"),
    ],
  };
  const r = overview(data, "2026-02");
  expect(r.trend[0].date).toBe("2025-03");
  expect(r.current).toMatchObject({
    income: 1000,
    expense: 220,
    investment: 50,
    cash: 630,
  });
  expect(r.surplus).toBe(730);
  expect(r.savings).toBe(78);
  expect(r.adherence).toBe(85);
  expect(r.funds[0]).toMatchObject({ spent: 140, budget: 1200 });
  expect(r.expenses.find((e) => e.name === "Food")).toMatchObject({
    variance: 20,
    pct: 20,
    status: "Over",
  });
  expect(r.expenses.find((e) => e.name === "Insurance")?.status).toBe(
    "Warning",
  );
  expect(r.expenses.find((e) => e.name === "Other")?.pct).toBeNull();
  expect(r.investments[0].status).toBe("Met");
  expect(overview(base, "2025-01").savings).toBeNull();
});
test("market history has gaps, protects latest value and rolls back stale writes", async () => {
  const db = new Ledger("test-marks");
  try {
    const month = today().slice(0, 7),
      past = shift(month, -2);
    for (const name of ["First", "Second"]) {
      await saveHolding(
        db,
        { name, asset_class: "gold", monthly_sip_target: 100 },
        undefined,
        { date: past + "-01", cost: 100, value: 120 },
      );
    }
    const [a, b] = await db.investments.toArray();
    await markValues(db, past, [{ holding: b, value: 104 }]);
    await expect(
      markValues(db, past, [
        { holding: a, value: 101 },
        { holding: b, value: 105 },
      ]),
    ).rejects.toThrow("changed");
    expect(
      (await db.investments.get(a.id))?.valuations?.[past],
    ).toBeUndefined();
    await markValues(db, past, [{ holding: a, value: 101 }]);
    const data = {
      ...base,
      holdings: await db.investments.toArray(),
      logs: await db.investment_logs.toArray(),
    };
    expect(portfolioSummary(data)).toMatchObject({
      net: 240,
      invested: 200,
      gain: 40,
      returns: 20,
    });
    expect(
      overview(data, month)
        .trend.slice(-3)
        .map((r) => r.portfolio),
    ).toEqual([205, null, 240]);
    await removeHolding(db, data.holdings[0]);
    expect(await db.investment_logs.count()).toBe(1);
  } finally {
    await db.delete();
  }
});
