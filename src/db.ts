import { encryptedStores } from "./security/storage";
import type { Cipher } from "./security/crypto";
import Dexie, { type Table } from "dexie";

export interface Account {
  id: string;
  name: string;
  type: "bank" | "credit_card" | "wallet";
  opening_balance: number;
  updated_at: string;
}
export interface Budget {
  id: string;
  category: string;
  type: "expense" | "investment";
  frequency: "monthly" | "quarterly" | "annual";
  planned_amount: number;
  monthly_equivalent: number;
  notes: string;
}
type Bucket = "expense" | "income" | "investment" | "self_transfer";
export interface Transaction {
  id: string;
  account_id: string;
  txn_date: string;
  raw_description: string;
  clean_merchant: string;
  amount: number;
  type: "debit" | "credit";
  category: string;
  bucket: Bucket;
  linked_investment_id: string | null;
  is_verified: boolean;
  dedupe_hash: string;
  notes: string;
}
export interface Rule {
  id: string;
  match_keyword: string;
  assigned_merchant: string;
  assigned_category: string;
  assigned_bucket: Bucket;
  auto_link_investment_id: string | null;
}
export interface Investment {
  id: string;
  name: string;
  asset_class:
    "equity_mf" | "stocks" | "debt_fd" | "gold" | "epf_ppf" | "other";
  invested_amount: number;
  current_value: number;
  monthly_sip_target: number;
  last_updated: string;
  // Optional month-end marks keep older v1 records readable without a new store.
  valuations?: Record<string, number>;
}
export interface InvestmentLog {
  id: string;
  investment_id: string;
  bank_txn_id: string | null;
  txn_date: string;
  type: "buy" | "sell" | "dividend";
  amount: number;
}

export const groups = ["Monthly expenses", "Annual & quarterly", "Investments"];
const defaults = [
  [
    "Rent & housing",
    "Groceries",
    "Utilities & bills",
    "Transport & fuel",
    "Dining out",
    "Shopping",
    "Health & wellness",
    "EMIs",
  ],
  [
    "Insurance premiums",
    "Travel",
    "Vehicle service",
    "Subscriptions",
    "Festivals & gifts",
  ],
  [
    "Equity mutual funds",
    "Stocks",
    "Debt & fixed deposits",
    "Gold",
    "EPF & PPF",
    "Other investments",
  ],
];
export function budget(
  group: number,
  category: string,
  id: string = crypto.randomUUID(),
): Budget {
  return {
    id,
    category,
    type: group === 2 ? "investment" : "expense",
    frequency: group === 1 ? "annual" : "monthly",
    planned_amount: 0,
    monthly_equivalent: 0,
    notes: "",
  };
}
export function calculate(row: Budget): Budget {
  const months = { monthly: 1, quarterly: 3, annual: 12 }[row.frequency];
  return { ...row, monthly_equivalent: row.planned_amount / months };
}
export function starterBudgets() {
  return defaults.flatMap((list, g) =>
    list.map((name, i) => budget(g, name, "0-" + g + "-" + i)),
  );
}
export class Ledger extends Dexie {
  accounts!: Table<Account, string>;
  planned_budgets!: Table<Budget, string>;
  transactions!: Table<Transaction, string>;
  categorization_rules!: Table<Rule, string>;
  investments!: Table<Investment, string>;
  investment_logs!: Table<InvestmentLog, string>;
  hashIndex: (v: string) => string = (v) => v;
  constructor(name = "WealthLedger", key?: Cipher) {
    super(name);
    this.version(1).stores({
      accounts: "id,type,updated_at",
      planned_budgets: "id,category,type,frequency",
      transactions:
        "id,&dedupe_hash,account_id,txn_date,[account_id+txn_date],category,bucket,linked_investment_id",
      categorization_rules: "id,match_keyword",
      investments: "id,asset_class,last_updated",
      investment_logs: "id,investment_id,bank_txn_id,txn_date",
    });
    if (key) {
      encryptedStores(this, key);
      this.hashIndex = (v) => key.index(v);
    }
    this.on("populate", (tx) => {
      const rows = starterBudgets();
      return tx
        .table("planned_budgets")
        .bulkAdd(rows)
        .then(() => {});
    });
  }
}
export let db: Ledger;
export function openWorkspace(name: string, key?: Cipher) {
  if (db) throw Error("Workspace already open");
  db = new Ledger(name, key);
  return db.planned_budgets.toArray();
}
export const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
