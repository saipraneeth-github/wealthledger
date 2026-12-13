import "fake-indexeddb/auto";
import { test, expect, vi, afterEach } from "vitest";
import * as XLSX from "xlsx";
import { Ledger, calculate, budget } from "../db";
import { validate, tabs, replace, snapshot, type Snapshot } from "./snapshot";
import { workbook } from "./excel";
import { decode, grid, readMaster, writeMaster, createMaster } from "./sheets";
import { fingerprint, reconcile } from "./merge";

const timestamp = "2026-04-01T00:00:00.000Z";
function sample(): Snapshot {
  return validate({
    format: "WealthLedger/1",
    income: 12000,
    accounts: [
      {
        id: "acc",
        name: "Bank",
        type: "bank",
        opening_balance: 250.75,
        updated_at: timestamp,
      },
    ],
    planned_budgets: [
      calculate({ ...budget(1, "Fees", "budget"), planned_amount: 120 }),
    ],
    transactions: [
      {
        id: "t",
        account_id: "acc",
        txn_date: "2026-04-01",
        raw_description: "=1+2",
        clean_merchant: "Test",
        amount: 50,
        type: "debit",
        category: "Fund",
        bucket: "investment",
        linked_investment_id: "fund",
        is_verified: false,
        dedupe_hash: "a".repeat(64),
        notes: "",
      },
    ],
    categorization_rules: [
      {
        id: "rule",
        match_keyword: "Test",
        assigned_merchant: "Sample",
        assigned_category: "Fund",
        assigned_bucket: "investment",
        auto_link_investment_id: "fund",
      },
    ],
    investments: [
      {
        id: "fund",
        name: "Test",
        asset_class: "stocks",
        invested_amount: 50,
        current_value: 55,
        monthly_sip_target: 50,
        last_updated: timestamp,
        valuations: { "2026-04": 55 },
      },
    ],
    investment_logs: [
      {
        id: "log",
        investment_id: "fund",
        bank_txn_id: "t",
        txn_date: "2026-04-01",
        type: "buy",
        amount: 50,
      },
    ],
  });
}
afterEach(() => vi.unstubAllGlobals());
test("Excel round-trip keeps literal narration, dates, numeric totals and filters", () => {
  const book = workbook(sample(), "2026-04");
  const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const saved = XLSX.read(bytes, { type: "array" });
  expect(saved.SheetNames).toEqual([
    "Summary",
    "All_Transactions",
    "Plan_vs_Actual",
    "Investments",
  ]);
  expect(saved.Sheets.All_Transactions.C2.v).toBe("=1+2");
  expect(saved.Sheets.All_Transactions.C2.f).toBeUndefined();
  expect(saved.Sheets.All_Transactions.E2.v).toBe(50);
  expect(saved.Sheets.All_Transactions["!autofilter"]).toBeDefined();
  expect(saved.Sheets.Summary.B2.v).toBe(255.75);
  expect(saved.Sheets.Summary.B11.v).toBe(-50);
  expect(saved.Sheets.Investments.F2.v).toBe(0.1);
});
test("Sheets preserves income, log links, false, null and historical marks", () => {
  const data = sample();
  const grids = tabs.map((t) => grid(t, data));
  expect(decode(grids)).toEqual(data);
  grids[0][0][0] = "unknown";
  expect(() => decode(grids)).toThrow(/layout/);
  expect(() => validate({ ...data, locker: "invalid" })).toThrow();
  expect(() => validate({ ...data, investment_logs: [] })).toThrow();
  expect(() => validate({ ...data, accounts: [] })).toThrow();
});
test("three-way sync keeps disjoint edits, handles deletion and pauses on conflicting records", async () => {
  const a = sample(),
    b = sample(),
    base = await fingerprint(a);
  a.income = 12500;
  b.transactions[0].notes = "edited";
  b.categorization_rules = [];
  const merge = await reconcile(a, b, base);
  expect(merge).toMatchObject({ push: 1, pull: 2, deletions: 1 });
  expect(merge.next?.income).toBe(12500);
  expect(merge.next?.transactions[0].notes).toBe("edited");
  a.transactions[0].notes = "different";
  expect((await reconcile(a, b, base)).next).toBeNull();
  expect(
    (await reconcile(a, b, base, "sheet")).next?.transactions[0].notes,
  ).toBe("edited");
});
test("restore changes only the six stores and income, and rejects stale or invalid replacements", async () => {
  const db = new Ledger("restore-test");
  const storage = new Map([["locker", "encrypted"]]);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  try {
    const before = await snapshot(db);
    await replace(db, JSON.parse(JSON.stringify(sample())), before);
    expect(await snapshot(db)).toEqual(sample());
    expect(storage.get("locker")).toBe("encrypted");
    await expect(replace(db, before, before)).rejects.toThrow(/Local changes/);
    await expect(
      replace(db, { ...sample(), accounts: [] }, sample()),
    ).rejects.toThrow();
    expect(await snapshot(db)).toEqual(sample());
  } finally {
    await db.delete();
  }
});
test("Google API creation, reading and atomic updates use literal cells", async () => {
  const data = sample();
  const id = "synthetic-master-id";
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ spreadsheetId: id }))
    .mockResolvedValueOnce(
      Response.json({
        sheets: tabs.map((title, sheetId) => ({
          properties: {
            title,
            sheetId,
            gridProperties: { rowCount: 1000, columnCount: 26 },
          },
        })),
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        valueRanges: tabs.map((t) => ({ values: grid(t, data) })),
      }),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", fetch);
  expect(await createMaster("fake", data)).toBe(id);
  const remote = await readMaster("fake", id);
  expect(remote.snapshot).toEqual(data);
  await writeMaster("fake", id, remote.info, data);
  expect(fetch).toHaveBeenCalledTimes(4);
  const body = JSON.parse(fetch.mock.calls[3][1].body);
  expect(body.requests).toHaveLength(12);
  expect(
    body.requests[4].updateCells.rows[1].values[3].userEnteredValue,
  ).toEqual({ stringValue: "=1+2" });
});
