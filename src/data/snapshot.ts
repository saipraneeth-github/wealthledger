import { preferences } from "../workspace";
import { z } from "zod";
import { calculate, type Ledger } from "../db";
import { paise } from "../finance";
import { RE2JS } from "re2js";

const text = z.string().max(50000);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const money = z
  .number()
  .finite()
  .refine((v) => Number.isSafeInteger(paise(v)) && paise(v) / 100 === v);
const positive = money.nonnegative();
const bucket = z.enum(["expense", "income", "investment", "self_transfer"]);
const time = z.iso.datetime({ offset: true });
export const schemas = {
  accounts: z.strictObject({
    id,
    name: text.trim().min(1),
    type: z.enum(["bank", "wallet", "credit_card"]),
    opening_balance: money,
    updated_at: time,
  }),
  planned_budgets: z.strictObject({
    id,
    category: text.trim().min(1),
    type: z.enum(["expense", "investment"]),
    frequency: z.enum(["monthly", "quarterly", "annual"]),
    planned_amount: positive,
    monthly_equivalent: z.number().nonnegative(),
    notes: text,
  }),
  transactions: z.strictObject({
    id,
    account_id: id,
    txn_date: z.iso.date(),
    raw_description: text.min(1),
    clean_merchant: text,
    amount: positive.gt(0),
    type: z.enum(["debit", "credit"]),
    category: text,
    bucket,
    linked_investment_id: id.nullable(),
    is_verified: z.boolean(),
    dedupe_hash: z.string().regex(/^[a-f0-9]{64}$/),
    notes: text,
  }),
  categorization_rules: z.strictObject({
    id,
    match_keyword: text.trim().min(1).max(160),
    assigned_merchant: text,
    assigned_category: text,
    assigned_bucket: bucket,
    auto_link_investment_id: id.nullable(),
  }),
  investments: z.strictObject({
    id,
    name: text.trim().min(1),
    asset_class: z.enum([
      "equity_mf",
      "stocks",
      "debt_fd",
      "gold",
      "epf_ppf",
      "other",
    ]),
    invested_amount: positive,
    current_value: positive,
    monthly_sip_target: positive,
    last_updated: time,
    valuations: z
      .record(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), positive)
      .optional(),
  }),
  investment_logs: z.strictObject({
    id,
    investment_id: id,
    bank_txn_id: id.nullable(),
    txn_date: z.iso.date(),
    type: z.enum(["buy", "sell", "dividend"]),
    amount: positive.gt(0),
  }),
};
export type Tab = keyof typeof schemas;
export const tabs = Object.keys(schemas) as Tab[];
const schema = z.strictObject({
  format: z.literal("WealthLedger/1"),
  income: positive,
  accounts: schemas.accounts.array(),
  planned_budgets: schemas.planned_budgets.array(),
  transactions: schemas.transactions.array(),
  categorization_rules: schemas.categorization_rules.array(),
  investments: schemas.investments.array(),
  investment_logs: schemas.investment_logs.array(),
});
export type Snapshot = z.infer<typeof schema>;
export class DataError extends Error {}
export function validate(input: unknown): Snapshot {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const [tab, index, col] = parsed.error.issues[0].path;
    throw new DataError(
      "Invalid ledger data in " +
        String(tab ?? "backup") +
        (typeof index === "number" ? " at row " + (index + 2) : "") +
        (col ? " (" + String(col) + ")" : "") +
        ".",
    );
  }
  const s = parsed.data;
  function unique(values: string[], what: string) {
    if (new Set(values).size !== values.length)
      throw new DataError(
        "Duplicate " + what + ". Check the data before continuing.",
      );
  }
  for (const tab of tabs)
    unique(
      s[tab].map((row) => row.id),
      tab + " ID",
    );
  unique(
    s.transactions.map((t) => t.dedupe_hash),
    "bank transaction",
  );
  unique(
    s.accounts.map((a) => a.name.toLowerCase()),
    "account name",
  );
  unique(
    s.investments.map((h) => h.name.toLowerCase()),
    "holding name",
  );
  const accounts = new Set(s.accounts.map((a) => a.id));
  const holdings = new Set(s.investments.map((h) => h.id));
  const tx = new Map(s.transactions.map((t) => [t.id, t]));
  const links = new Set<string>();
  const totals = new Map<string, number>();
  for (const log of s.investment_logs) {
    const change =
      log.type === "dividend"
        ? 0
        : paise(log.amount) * (log.type === "buy" ? 1 : -1);
    totals.set(
      log.investment_id,
      (totals.get(log.investment_id) ?? 0) + change,
    );
    if (!holdings.has(log.investment_id))
      throw new DataError("An investment log has no holding.");
    if (log.bank_txn_id) {
      const t = tx.get(log.bank_txn_id);
      if (
        !t ||
        links.has(t.id) ||
        t.linked_investment_id !== log.investment_id ||
        t.amount !== log.amount ||
        t.txn_date !== log.txn_date ||
        log.type !== "buy"
      )
        throw new DataError(
          "An investment entry does not match its bank transaction.",
        );
      links.add(t.id);
    }
  }
  for (const h of s.investments) {
    const date = Object.keys(h.valuations ?? {})
      .sort()
      .at(-1);
    if (date && h.valuations?.[date] !== h.current_value)
      throw new DataError(
        "A holding does not match its latest market value. Check the valuations.",
      );
    if ((totals.get(h.id) ?? 0) !== paise(h.invested_amount))
      throw new DataError(
        "Invested capital and investment logs do not agree. Reconcile both before syncing.",
      );
  }
  for (const t of s.transactions) {
    if (!accounts.has(t.account_id))
      throw new DataError("A transaction has no account.");
    if (
      t.linked_investment_id &&
      (!links.has(t.id) || t.type !== "debit" || t.bucket !== "investment")
    )
      throw new DataError(
        "A linked transaction is missing its investment purchase.",
      );
  }
  for (const r of s.categorization_rules) {
    if (r.auto_link_investment_id && !holdings.has(r.auto_link_investment_id))
      throw new DataError("A saved rule refers to a missing holding.");
    if (/^\/.+\/$/.test(r.match_keyword)) {
      try {
        if (
          RE2JS.compile(r.match_keyword.slice(1, -1), RE2JS.CASE_INSENSITIVE)
            .matcher("")
            .find()
        )
          throw Error();
      } catch {
        throw new DataError("Invalid saved rule expression.");
      }
    }
  }
  s.planned_budgets = s.planned_budgets.map(calculate);
  return s;
}
export async function snapshot(db: Ledger) {
  return db.transaction("r", db.tables, async () => {
    const entries = await Promise.all(
      tabs.map(async (tab) => [tab, await db.table(tab).toArray()]),
    );
    return validate({
      format: "WealthLedger/1",
      income: Number(preferences.getItem("monthlyIncome") || 0),
      ...Object.fromEntries(entries),
    });
  });
}
export async function replace(db: Ledger, input: unknown, expected: Snapshot) {
  const next = validate(input);
  const before = preferences.getItem("monthlyIncome");
  let wrote = false;
  try {
    await db.transaction("rw", db.tables, async () => {
      if (JSON.stringify(await snapshot(db)) !== JSON.stringify(expected))
        throw new DataError("Local changes detected. Review and retry.");
      for (const tab of tabs) {
        await db.table(tab).clear();
        await db.table(tab).bulkAdd(next[tab]);
      }
      preferences.setItem("monthlyIncome", String(next.income));
      wrote = true;
    });
  } catch (e) {
    if (wrote) {
      if (before === null) preferences.removeItem("monthlyIncome");
      else preferences.setItem("monthlyIncome", before);
    }
    throw e;
  }
  window.dispatchEvent(new Event("ledger-updated"));
}
export function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function backup(s: Snapshot) {
  download(
    new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }),
    "WealthLedger-" + new Date().toISOString().replaceAll(":", "-") + ".json",
  );
}
export function message(e: unknown) {
  return e instanceof DataError
    ? e.message
    : "Could not complete this action. Check the file, storage and network, then retry.";
}
