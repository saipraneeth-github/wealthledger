import { Cipher } from "../security/crypto";
import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { Ledger } from "../db";
import { saveAccount } from "../finance";
import { rowsToLines, detectMapping, verifyBalanceChain } from "./engine";
import { importRows, review } from "./ledger";
const table = [
  ["Txn Date", "Narration", "Withdrawal", "Deposit", "Balance"],
  ["01/04/2026", "UPI/FUND/1", "1,000.25", "", "2,000"],
  ["", "recurring", "", "", ""],
  ["02-Apr-26", "UPI/fund/2", "200", "", "1800"],
  ["03-04-2026", "IMPS/Wages", "", "1,00,000", "1,01,800"],
];
const detected = detectMapping(table);
const { lines } = rowsToLines(table, detected.headerRow, detected.mapping, {
  dayFirst: true,
});
test("Indian dates, multi-line descriptions, paise and balances", () => {
  expect(lines.map((l) => l.txnDate)).toEqual([
    "2026-04-01",
    "2026-04-02",
    "2026-04-03",
  ]);
  expect(lines[0].narration).toBe("UPI/FUND/1 recurring");
  expect(verifyBalanceChain(lines)).toMatchObject({
    status: "PASS",
    totalDebit: "1200.25",
    totalCredit: "100000.00",
  });
  expect(
    verifyBalanceChain([...lines.slice(0, 2), { ...lines[2], balance: "20" }])
      .status,
  ).toBe("FAIL");
});
test("signed amounts and invalid dates", () => {
  const r = rowsToLines(
    [
      ["01/01/2026", "x", "-45"],
      ["03/01/2026", "y", "90"],
      ["31/02/2026", "z", "3"],
    ],
    -1,
    { date: 0, narration: 1, amount: 2 },
    { signed: true },
  );
  expect(r.lines.map((l) => [l.debit, l.credit])).toEqual([
    ["45.00", "0.00"],
    ["0.00", "90.00"],
  ]);
  expect(r.skipped).toHaveLength(1);
});
test.each([true, false])(
  "rules, import idempotence, atomic buy, rollback and relinking encrypted=%s",
  async (encrypted) => {
    const db = new Ledger(
      "test-bank",
      encrypted
        ? new Cipher(crypto.getRandomValues(new Uint8Array(64)))
        : undefined,
    );
    try {
      const id = await saveAccount(db, {
        name: "Test",
        type: "bank",
        opening_balance: 0,
      });
      expect(await importRows(db, id, [...lines, lines[0]])).toMatchObject({
        added: 3,
        skipped: 1,
      });
      const first = await db.transactions
        .filter((r) => r.txn_date === "2026-04-01")
        .first();
      if (!first) throw Error();
      const changes = {
        bucket: "investment" as const,
        category: "Equity",
        notes: "",
        clean_merchant: "Fund",
        linked_investment_id: null,
        is_verified: true,
      };
      const create = { name: "Fund", asset_class: "equity_mf" as const };
      await expect(
        review(db, first, changes, "no-match", create),
      ).rejects.toThrow("keyword");
      expect(await db.investments.count()).toBe(0);
      expect(await db.investment_logs.count()).toBe(0);
      expect(await review(db, first, changes, "/upi.FUND/", create)).toBe(1);
      expect(await importRows(db, id, lines)).toEqual({
        added: 0,
        skipped: 3,
        ids: [],
      });
      const next = { ...lines[1], txnDate: "2026-05-01" };
      await importRows(db, id, [next]);
      expect(await db.investment_logs.count()).toBe(3);
      expect((await db.investments.toArray())[0].invested_amount).toBe(1400.25);
      const current = await db.transactions.get(first.id);
      if (!current) throw Error();
      await review(db, current, { ...changes, bucket: "expense" });
      expect((await db.investments.toArray())[0].invested_amount).toBe(400);
      expect(await db.investment_logs.count()).toBe(2);
      expect(await db.transactions.filter((r) => r.is_verified).count()).toBe(
        1,
      );
    } finally {
      await db.delete();
    }
  },
);
