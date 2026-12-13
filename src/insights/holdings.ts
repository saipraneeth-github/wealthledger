import type { Investment, Ledger } from "../db";
import { today } from "./model";
import { paise } from "../finance";
export class HoldingError extends Error {}
export function amount(value: FormDataEntryValue | null) {
  const n = Number(value);
  if (
    value === null ||
    value === "" ||
    !Number.isFinite(n) ||
    n < 0 ||
    n > 99999999999.99 ||
    paise(n) / 100 !== n
  )
    throw new HoldingError(
      "Enter a positive amount or zero with at most two decimal places.",
    );
  return n;
}

function check(current: Investment | undefined, old: Investment) {
  if (!current || JSON.stringify(current) !== JSON.stringify(old))
    throw new HoldingError(
      "A holding changed. Reopen this form for the latest figures.",
    );
}
export function saveHolding(
  db: Ledger,
  input: Pick<Investment, "name" | "asset_class" | "monthly_sip_target">,
  existing?: Investment,
  opening?: { cost: number; value: number; date: string },
) {
  return db.transaction("rw", db.investments, db.investment_logs, async () => {
    if (existing) check(await db.investments.get(existing.id), existing);
    const name = input.name.trim();
    if (
      !name ||
      (await db.investments
        .filter(
          (h) =>
            h.id !== existing?.id &&
            h.name.toLowerCase() === name.toLowerCase(),
        )
        .first())
    )
      throw new HoldingError("Enter a unique holding name.");
    const updated = { ...input, name, last_updated: new Date().toISOString() };
    if (existing) return db.investments.put({ ...existing, ...updated });
    if (!opening || !opening.date || opening.date > today())
      throw new HoldingError("Enter a valid opening date up to today.");
    const id = crypto.randomUUID();
    await db.investments.add({
      ...updated,
      id,
      invested_amount: opening.cost,
      current_value: opening.value,
      valuations: { [today().slice(0, 7)]: opening.value },
    });
    if (opening.cost)
      await db.investment_logs.add({
        id: crypto.randomUUID(),
        investment_id: id,
        bank_txn_id: null,
        txn_date: opening.date,
        type: "buy",
        amount: opening.cost,
      });
    return id;
  });
}
export function markValues(
  db: Ledger,
  month: string,
  marks: { holding: Investment; value: number }[],
) {
  return db.transaction("rw", db.investments, async () => {
    if (
      !marks.length ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month > today().slice(0, 7)
    )
      throw new HoldingError("Enter values for a month up to today.");
    for (const { holding, value } of marks) {
      check(await db.investments.get(holding.id), holding);
      const valuations = {
        ...holding.valuations,
        [month]: amount(String(value)),
      };
      const latest = Object.keys(valuations).sort().at(-1)!;
      await db.investments.update(holding.id, {
        valuations,
        current_value: valuations[latest],
        last_updated: new Date().toISOString(),
      });
    }
  });
}
export function removeHolding(db: Ledger, h: Investment) {
  return db.transaction(
    "rw",
    db.investments,
    db.transactions,
    db.investment_logs,
    db.categorization_rules,
    async () => {
      check(await db.investments.get(h.id), h);
      if (
        (await db.transactions
          .where("linked_investment_id")
          .equals(h.id)
          .first()) ||
        (await db.investment_logs
          .filter((l) => l.investment_id === h.id && !!l.bank_txn_id)
          .first()) ||
        (await db.categorization_rules
          .filter((r) => r.auto_link_investment_id === h.id)
          .first())
      )
        throw new HoldingError(
          "Remove this holding’s transaction links and saved rules first.",
        );
      await db.investment_logs.where("investment_id").equals(h.id).delete();
      await db.investments.delete(h.id);
    },
  );
}
