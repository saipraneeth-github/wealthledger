import type {
  Account,
  Budget,
  Transaction,
  Investment,
  InvestmentLog,
} from "../db";
import { paise, plan } from "../finance";

export type Data = {
  accounts: Account[];
  budgets: Budget[];
  transactions: Transaction[];
  holdings: Investment[];
  logs: InvestmentLog[];
};
export function today(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function shift(month: string, offset: number) {
  const [y, m] = month.split("-").map(Number);
  return today(new Date(y, m - 1 + offset, 1)).slice(0, 7);
}
export function monthName(month: string, short = false) {
  return new Date(month + "-01T12:00").toLocaleDateString(
    "en-IN",
    short ? { month: "short" } : { month: "long", year: "numeric" },
  );
}
export function percent(n: number | null) {
  return n === null ? "—" : Number(n.toFixed(1)) + "%";
}
export function ratio(a: number, b: number) {
  return b > 0 ? (a / b) * 100 : null;
}
const signed = (row: Transaction) =>
  paise(row.amount) * (row.type === "credit" ? 1 : -1);
const key = (s: string) => s.trim().toLowerCase();
export function comparison(
  rows: Transaction[],
  budgets: Budget[],
  type: Budget["type"],
) {
  const categories = new Map<
    string,
    { name: string; annual: number; spent: number }
  >();
  function entry(name: string) {
    const id = key(name);
    if (!categories.has(id)) categories.set(id, { name, annual: 0, spent: 0 });
    return categories.get(id)!;
  }
  for (const b of budgets)
    if (b.type === type)
      entry(b.category).annual +=
        paise(b.planned_amount) *
        { monthly: 12, quarterly: 4, annual: 1 }[b.frequency];
  for (const t of rows)
    if (t.bucket === type)
      entry(t.category.trim() || "Uncategorised").spent -= signed(t);
  return Array.from(categories.values())
    .filter((r) => r.annual || r.spent)
    .map(({ name, annual, spent }) => {
      const target = Math.round(annual / 12);
      const status =
        type === "investment"
          ? spent >= target
            ? "Met"
            : spent >= target * 0.9
              ? "Warning"
              : "Below"
          : spent > target
            ? "Over"
            : target > 0 && spent >= target * 0.9
              ? "Warning"
              : "Under";
      return {
        name,
        planned: target / 100,
        actual: spent / 100,
        variance: (spent - target) / 100,
        pct: ratio(spent - target, target),
        status,
      };
    })
    .sort(
      (a, b) => Math.max(b.planned, b.actual) - Math.max(a.planned, a.actual),
    );
}

export function overview(data: Data, month: string) {
  const { accounts, transactions, holdings, logs, budgets } = data;
  const monthly = transactions.filter((t) => t.txn_date.startsWith(month));
  const year = month.slice(0, 4);
  const ytd = transactions.filter(
    (t) =>
      t.txn_date.startsWith(year) &&
      t.txn_date.slice(0, 7) <= month &&
      t.bucket === "expense",
  );
  const funds = budgets
    .filter(
      (b) =>
        b.type === "expense" &&
        b.frequency !== "monthly" &&
        b.planned_amount > 0,
    )
    .map((b) => {
      const budget =
        paise(b.planned_amount) * (b.frequency === "annual" ? 1 : 4);
      const spent = ytd.reduce(
        (n, t) => (key(t.category) === key(b.category) ? n - signed(t) : n),
        0,
      );
      return {
        name: b.category,
        budget: budget / 100,
        spent: spent / 100,
        pct: (100 * spent) / budget,
      };
    });
  const expenses = comparison(monthly, budgets, "expense");
  const investments = comparison(monthly, budgets, "investment");
  const [regular, irregular, target] = plan(budgets, 0).totals;
  const budget = (paise(regular) + paise(irregular)) / 100;
  const flows = new Map<
    string,
    { income: number; expense: number; investment: number; movement: number }
  >();
  let cash = accounts.reduce((s, a) => s + paise(a.opening_balance), 0);
  const start = shift(month, -11);
  for (const t of transactions) {
    const date = t.txn_date.slice(0, 7);
    const amount = signed(t);
    if (date < start) {
      cash += amount;
      continue;
    }
    const f = flows.get(date) ?? {
      income: 0,
      expense: 0,
      investment: 0,
      movement: 0,
    };
    f.movement += amount;
    if (t.bucket !== "self_transfer")
      f[t.bucket] += t.bucket === "income" ? amount : -amount;
    flows.set(date, f);
  }
  const first = new Map<string, string>();
  for (const h of holdings)
    first.set(
      h.id,
      Object.keys(h.valuations ?? {}).sort()[0] ?? h.last_updated.slice(0, 7),
    );
  for (const l of logs)
    if (l.txn_date.slice(0, 7) < (first.get(l.investment_id) ?? "9999"))
      first.set(l.investment_id, l.txn_date.slice(0, 7));
  const trend = Array.from({ length: 12 }, (_, i) => {
    const date = shift(start, i),
      flow = flows.get(date);
    cash += flow?.movement ?? 0;
    const active = holdings.filter((h) => first.get(h.id)! <= date);
    const valued = active.every((h) => h.valuations?.[date] !== undefined);
    const hasData = !!flow || active.length > 0 || date === month;
    const portfolio =
      valued && hasData
        ? active.reduce((sum, h) => sum + paise(h.valuations![date]), 0)
        : null;
    return {
      date,
      name: monthName(date, true),
      income: (flow?.income ?? 0) / 100,
      expense: (flow?.expense ?? 0) / 100,
      investment: (flow?.investment ?? 0) / 100,
      cash: cash / 100,
      portfolio: portfolio === null ? null : portfolio / 100,
      net: portfolio === null ? null : (cash + portfolio) / 100,
    };
  });
  const current = trend[11];
  const savings = paise(current.income) - paise(current.expense);
  const excess = expenses.reduce(
    (n, r) => n + Math.max(0, paise(r.variance)),
    0,
  );
  return {
    monthly,
    expenses,
    investments,
    funds,
    trend,
    current,
    target,
    budget,
    unverified: monthly.filter((t) => !t.is_verified).length,
    surplus: (savings - paise(current.investment)) / 100,
    savings: ratio(savings, paise(current.income)),
    adherence:
      budget > 0 ? Math.max(0, 100 - (100 * excess) / paise(budget)) : null,
  };
}

export function portfolioSummary(data: Data) {
  const invested = data.holdings.reduce(
    (n, h) => n + paise(h.invested_amount),
    0,
  );
  const value = data.holdings.reduce((n, h) => n + paise(h.current_value), 0);
  const cash =
    data.accounts.reduce((n, a) => n + paise(a.opening_balance), 0) +
    data.transactions.reduce((n, t) => n + signed(t), 0);
  const missing = data.holdings.filter(
    (h) =>
      !Object.keys(h.valuations ?? {}).length &&
      h.current_value === 0 &&
      h.invested_amount > 0,
  );
  return {
    invested: invested / 100,
    value: value / 100,
    gain: (value - invested) / 100,
    returns: ratio(value - invested, invested),
    cash: cash / 100,
    net: (cash + value) / 100,
    missing,
  };
}
