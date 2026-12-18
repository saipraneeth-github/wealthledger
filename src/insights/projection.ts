import { paise } from "../finance";
import { shift } from "./model";

export const fields = {
  years: ["Years", 1, 50, 10],
  inflation: ["Inflation (%)", 0, 25, 5],
  growth: ["Income growth (%)", -50, 30, 5],
  rate: ["Return (%)", -50, 30, 7],
  reserve: ["Cash floor (₹)", 0, 1e10, 0],
  goal: ["Net worth goal today (₹)", 0, 1e11, 0],
  earnings: ["Income change (₹)", -1e9, 1e9, 0],
  spending: ["Expense change (₹)", -1e9, 1e9, 0],
  sip: ["SIP change (₹)", -1e9, 1e9, 0],
  pause: ["Months without pay", 0, 600, 0],
  purchase: ["One-off cost (₹)", 0, 1e10, 0],
  due: ["Due in month", 1, 600, 1],
} as const;
export type Key = keyof typeof fields;
export type Draft = Record<Key, string>;
export type Plan = Record<Key, number>;
export const keys = Object.keys(fields) as Key[];
export const defaults = Object.fromEntries(
  keys.map((k) => [k, String(fields[k][3])]),
) as Draft;
export type Start = {
  month: string;
  cash: number;
  portfolio: number;
  income: number;
  expense: number;
  investment: number;
};

export function validate(raw: unknown, start: Start) {
  const errors: Partial<Record<Key, string>> = {};
  const plan = {} as Plan;
  for (const k of keys) {
    const [, min, max] = fields[k];
    const value =
      raw && typeof raw === "object"
        ? (raw as Record<string, unknown>)[k]
        : undefined;
    const whole = ["years", "pause", "due"].includes(k);
    const n = Number(typeof value === "string" ? value : NaN);
    if (
      typeof value !== "string" ||
      !(whole ? /^\d+$/ : /^-?\d+(\.\d{1,2})?$/).test(value) ||
      n < min ||
      n > max
    )
      errors[k] = whole
        ? "Enter a whole number from " + min + " to " + max
        : "Use " + min + " to " + max + " with up to two decimals.";
    plan[k] = n;
  }
  if (plan.pause > plan.years * 12)
    errors.pause = "Exceeds the forecast period.";
  if (plan.purchase && plan.due > plan.years * 12)
    errors.due = "Exceeds the forecast period.";
  for (const [k, base] of [
    ["earnings", start.income],
    ["spending", start.expense],
    ["sip", start.investment],
  ] as const)
    if (paise(base) + paise(plan[k]) < 0)
      errors[k] = "The adjusted amount must be zero or more.";
  return { errors, plan, valid: !Object.keys(errors).length };
}

// All balances are integer paise. Round each monthly flow and growth posting once.
export function project(start: Start, p: Plan, whatIf: boolean) {
  const delta = (n: number) => (whatIf ? paise(n) : 0);
  const salary = paise(start.income) + delta(p.earnings);
  const bills = paise(start.expense) + delta(p.spending);
  const sip = paise(start.investment) + delta(p.sip);
  const floor = paise(p.reserve);
  const factor = (1 + p.rate / 100) ** (1 / 12);
  let cash = paise(start.cash),
    assets = paise(start.portfolio);
  const rows = [];
  for (let i = 0; i <= p.years * 12; i++) {
    let invested = 0,
      flow = 0;
    if (i) {
      const year = Math.floor((i - 1) / 12);
      const income =
        whatIf && i <= p.pause
          ? 0
          : Math.round(salary * (1 + p.growth / 100) ** year);
      const expense = Math.round(bills * (1 + p.inflation / 100) ** year);
      flow = income - expense - (i === p.due ? delta(p.purchase) : 0);
      cash += flow;
      invested = Math.min(sip, Math.max(0, cash - floor));
      cash -= invested;
      assets = Math.round(assets * factor) + invested;
    }
    const prices = (1 + p.inflation / 100) ** (i / 12);
    const goal = Math.round(paise(p.goal) * prices);
    const net = cash + assets;
    if (
      ![cash, assets, net, flow, goal, net - goal].every(Number.isSafeInteger)
    )
      return null;
    rows.push({
      month: shift(start.month, i),
      cash: cash / 100,
      portfolio: assets / 100,
      net: net / 100,
      real: Math.round(net / prices) / 100,
      goal: goal / 100,
      invested: invested / 100,
      short: i > 0 && invested < sip,
      flow: flow / 100,
    });
  }
  return {
    rows,
    end: rows[rows.length - 1],
    breach: rows.find((r) => r.cash < p.reserve),
    short: rows.filter((r) => r.short).length,
    low: rows.reduce((a, b) => (a.cash <= b.cash ? a : b)),
    hit: p.goal ? rows.find((r) => r.net >= r.goal) : undefined,
  };
}
