import { RE2JS } from "re2js";
import type { Ledger, Transaction, Rule, Investment } from "../db";
import { paise } from "../finance";
import type { ParsedLine } from "./engine";

export class ReviewError extends Error {}
export const buckets = {
  expense: "Expense",
  income: "Income",
  investment: "Investment",
  self_transfer: "Self-transfer",
};
export const classes = {
  equity_mf: "Equity mutual fund",
  stocks: "Stocks",
  debt_fd: "Debt / FD",
  gold: "Gold",
  epf_ppf: "EPF / PPF",
  other: "Other",
};

function matcher(keyword: string) {
  const text = keyword.trim();
  if (!text || text.length > 160)
    throw new ReviewError("Enter a keyword up to 160 characters.");
  if (text.startsWith("/") && text.endsWith("/") && text.length > 1) {
    try {
      const regex = RE2JS.compile(text.slice(1, -1), RE2JS.CASE_INSENSITIVE);
      if (regex.matcher("").find()) throw Error();
      return (s: string) => regex.matcher(s).find();
    } catch {
      throw new ReviewError(
        "Enter a valid expression that cannot match empty text.",
      );
    }
  }
  return (s: string) => s.toLowerCase().includes(text.toLowerCase());
}

export function ruleLookup(rules: Rule[]) {
  const compiled = rules.map((rule) => ({
    rule,
    match: matcher(rule.match_keyword),
  }));
  return (description: string) =>
    compiled.find((r) => r.match(description))?.rule;
}

export function tag(t: Transaction, rule: Rule): Transaction {
  return {
    ...t,
    clean_merchant: rule.assigned_merchant || t.clean_merchant,
    category: rule.assigned_category,
    bucket: rule.assigned_bucket,
    linked_investment_id:
      t.type === "debit" && rule.assigned_bucket === "investment"
        ? rule.auto_link_investment_id
        : null,
  };
}

async function makeRow(
  line: ParsedLine,
  account_id: string,
): Promise<Transaction> {
  const raw_description = line.narration.trim() || line.reference?.trim() || "";
  const amount = Number(line.debit) || Number(line.credit);
  if (
    !raw_description ||
    line.flags.includes("BOTH_SIDES") ||
    !(amount > 0) ||
    !Number.isSafeInteger(paise(amount))
  )
    throw new ReviewError(
      "Check the description and amount columns before importing.",
    );
  const data = JSON.stringify([
    line.txnDate,
    // A same-day reversal with identical narration is a separate movement.
    Number(line.debit) > 0 ? -paise(amount) : paise(amount),
    raw_description.toLowerCase().replace(/\s+/g, " "),
    account_id,
  ]);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(data),
  );
  const debit = Number(line.debit) > 0;
  return {
    id: crypto.randomUUID(),
    account_id,
    txn_date: line.txnDate,
    raw_description,
    amount,
    clean_merchant:
      raw_description
        .split(/[\/|]/)
        .map((x) => x.trim())
        .find(
          (x) =>
            /[a-z]{3}/i.test(x) && !/^(upi|imps|neft|rtgs|transfer)$/i.test(x),
        ) || raw_description,
    type: debit ? "debit" : "credit",
    category: "",
    bucket: debit ? "expense" : "income",
    linked_investment_id: null,
    is_verified: false,
    notes: "",
    dedupe_hash: Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join(""),
  };
}

async function updateLink(db: Ledger, t: Transaction, old?: Transaction) {
  if ((old?.linked_investment_id ?? null) === t.linked_investment_id) return;
  for (const [id, sign] of [
    [old?.linked_investment_id, -1],
    [t.linked_investment_id, 1],
  ] as const) {
    if (!id) continue;
    const holding = await db.investments.get(id);
    if (!holding)
      throw new ReviewError("Holding unavailable. Select another holding.");
    if (sign === -1)
      await db.investment_logs.where("bank_txn_id").equals(t.id).delete();
    else
      await db.investment_logs.add({
        id: crypto.randomUUID(),
        investment_id: id,
        bank_txn_id: t.id,
        amount: t.amount,
        txn_date: t.txn_date,
        type: "buy",
      });
    await db.investments.update(id, {
      invested_amount:
        (paise(holding.invested_amount) + sign * paise(t.amount)) / 100,
      last_updated: new Date().toISOString(),
    });
  }
}

export async function importRows(
  db: Ledger,
  account: string,
  lines: ParsedLine[],
) {
  const rows = await Promise.all(lines.map((line) => makeRow(line, account)));
  return db.transaction("rw", db.tables, async () => {
    if (!(await db.accounts.get(account)))
      throw new ReviewError("Select an existing account.");
    const lookup = ruleLookup(await db.categorization_rules.toArray());
    const present = new Set(
      await db.transactions
        .where("dedupe_hash")
        .anyOf(rows.map((r) => db.hashIndex(r.dedupe_hash)))
        .keys(),
    );
    const fresh: Transaction[] = [];
    for (let t of rows) {
      if (present.has(db.hashIndex(t.dedupe_hash))) continue;
      present.add(db.hashIndex(t.dedupe_hash));
      const hit = lookup(t.raw_description);
      if (hit) t = tag(t, hit);
      if (t.linked_investment_id) await updateLink(db, t);
      fresh.push(t);
    }
    await db.transactions.bulkAdd(fresh);
    return {
      added: fresh.length,
      skipped: rows.length - fresh.length,
      ids: fresh.map((t) => t.id),
    };
  });
}

export async function review(
  db: Ledger,
  original: Transaction,
  changes: Pick<
    Transaction,
    | "category"
    | "bucket"
    | "clean_merchant"
    | "notes"
    | "linked_investment_id"
    | "is_verified"
  >,
  keyword?: string,
  create?: Pick<Investment, "name" | "asset_class">,
) {
  return db.transaction(
    "rw",
    [
      db.transactions,
      db.investments,
      db.investment_logs,
      db.categorization_rules,
    ],
    async () => {
      const old = await db.transactions.get(original.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(original))
        throw new ReviewError("This transaction changed. Reopen it to review.");
      const t = {
        ...old,
        ...changes,
        category: changes.category.trim(),
        clean_merchant: changes.clean_merchant.trim(),
      };
      if (!t.category && t.bucket === "self_transfer")
        t.category = "Self-transfer";
      if (!t.category) throw new ReviewError("Choose or enter a category.");
      if (t.type !== "debit" || t.bucket !== "investment")
        t.linked_investment_id = null;
      else if (create) {
        const name = create.name.trim();
        if (
          !name ||
          (await db.investments
            .filter((i) => i.name.toLowerCase() === name.toLowerCase())
            .first())
        )
          throw new ReviewError("Enter a unique holding name.");
        t.linked_investment_id = crypto.randomUUID();
        await db.investments.add({
          id: t.linked_investment_id,
          name,
          asset_class: create.asset_class,
          invested_amount: 0,
          current_value: 0,
          monthly_sip_target: 0,
          last_updated: new Date().toISOString(),
        });
      }
      await updateLink(db, t, old);
      await db.transactions.put(t);
      let count = 0;
      if (keyword !== undefined) {
        const match = matcher(keyword);
        if (!match(t.raw_description))
          throw new ReviewError("The keyword must match this narration.");
        const existing = await db.categorization_rules
          .filter(
            (r) =>
              r.match_keyword.toLowerCase() === keyword.trim().toLowerCase(),
          )
          .first();
        const rule: Rule = {
          id: existing?.id ?? crypto.randomUUID(),
          match_keyword: keyword.trim(),
          assigned_bucket: t.bucket,
          assigned_category: t.category,
          assigned_merchant: t.clean_merchant,
          auto_link_investment_id: t.linked_investment_id,
        };
        await db.categorization_rules.put(rule);
        const others = await db.transactions
          .filter(
            (r) => r.id !== t.id && !r.is_verified && match(r.raw_description),
          )
          .toArray();
        for (const row of others) {
          const tagged = tag(row, rule);
          await updateLink(db, tagged, row);
          await db.transactions.put(tagged);
          count++;
        }
      }
      return count;
    },
  );
}
