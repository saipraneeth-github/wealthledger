import { type Account, type Budget, type Ledger } from "./db";

export function paise(value: number) {
  return Math.round(value * 100);
}

export function groupOf(row: Budget) {
  return row.type === "investment" ? 2 : row.frequency === "monthly" ? 0 : 1;
}

export function plan(rows: Budget[], income: number) {
  const annual = [0, 0, 0];
  for (const row of rows) {
    const periods = { annual: 1, quarterly: 4, monthly: 12 }[row.frequency];
    annual[groupOf(row)] += paise(row.planned_amount) * periods;
  }
  // Round once per bucket after combining the recurring amounts.
  const monthly = annual.map((n) => Math.round(n / 12));
  const used = monthly.reduce((sum, n) => sum + n, 0);
  return {
    totals: monthly.map((n) => n / 100),
    used: used / 100,
    left: (paise(income) - used) / 100,
    annualLeft: (paise(income) * 12 - annual.reduce((a, b) => a + b, 0)) / 100,
  };
}

export const accountKinds = {
  bank: "Bank account",
  credit_card: "Credit card",
  wallet: "Wallet",
};

export function balances(accounts: Account[]) {
  let cash = 0,
    owed = 0;
  for (const account of accounts) {
    const n = paise(account.opening_balance);
    if (n < 0) owed -= n;
    else cash += n;
  }
  return { cash: cash / 100, owed: owed / 100, net: (cash - owed) / 100 };
}

export class AccountError extends Error {}
export type AccountDraft = Pick<Account, "name" | "type" | "opening_balance">;
export async function saveAccount(
  db: Ledger,
  draft: AccountDraft,
  existing?: Account,
) {
  const name = draft.name.trim().replace(/\s+/g, " ");
  if (!name || name.length > 60)
    throw new AccountError("Enter an account name up to 60 characters.");
  const value = draft.opening_balance;
  if (
    !Number.isFinite(value) ||
    Math.abs(value) > 99999999999.99 ||
    paise(value) / 100 !== value
  )
    throw new AccountError(
      "Enter a valid amount with up to two decimal places.",
    );
  return db.transaction("rw", db.accounts, async () => {
    if (existing) await checkRevision(db, existing);
    const duplicate = await db.accounts
      .filter(
        (a) =>
          a.id !== existing?.id && a.name.toLowerCase() === name.toLowerCase(),
      )
      .first();
    if (duplicate)
      throw new AccountError(
        "This name is already in use. Choose a different name.",
      );
    const updated_at = new Date(
      Math.max(Date.now(), existing ? Date.parse(existing.updated_at) + 1 : 0),
    ).toISOString();
    return db.accounts.put({
      ...draft,
      name,
      id: existing?.id ?? crypto.randomUUID(),
      updated_at,
    });
  });
}
async function checkRevision(db: Ledger, account: Account) {
  if ((await db.accounts.get(account.id))?.updated_at !== account.updated_at)
    throw new AccountError(
      "This account changed in another tab. Close and reopen it.",
    );
}
export function removeAccount(db: Ledger, account: Account) {
  return db.transaction("rw", db.accounts, db.transactions, async () => {
    await checkRevision(db, account);
    if (await db.transactions.where("account_id").equals(account.id).first())
      throw new AccountError(
        "This account has transactions and cannot be removed.",
      );
    await db.accounts.delete(account.id);
  });
}
