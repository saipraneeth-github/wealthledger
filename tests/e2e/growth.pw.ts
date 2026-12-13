import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";

test("Three-month history preserves February when January is backfilled", async ({
  page: p,
}) => {
  await p.clock.setFixedTime(new Date("2027-02-28T12:00:00Z"));
  const months = ["2026-12", "2027-01", "2027-02"];
  const transactions = months.flatMap((month, i) =>
    [60000, 20000, [1500, 2500, 2800][i], 5000, [0, 1000, 1200][i]]
      .filter(Boolean)
      .map((amount, j) => {
        const id = month + "-" + j;
        const category = ["Salary", "Rent", "Groceries", "Fund", "Electricity"][
          j
        ];
        return {
          id,
          account_id: "bank",
          txn_date: month + "-0" + (j + 1),
          raw_description: category,
          clean_merchant: category,
          amount,
          type: j === 0 ? "credit" : "debit",
          category,
          bucket: j === 0 ? "income" : j === 3 ? "investment" : "expense",
          linked_investment_id: j === 3 ? "fund" : null,
          is_verified: true,
          dedupe_hash: createHash("sha256").update(id).digest("hex"),
          notes: "",
        };
      }),
  );
  const time = "2026-12-12T00:00:00Z";
  const data = {
    format: "WealthLedger/1",
    income: 60000,
    accounts: [
      {
        id: "bank",
        name: "Test bank",
        type: "bank",
        opening_balance: 25000,
        updated_at: time,
      },
    ],
    transactions,
    planned_budgets: [],
    categorization_rules: [],
    investments: [
      {
        id: "fund",
        name: "Demo index fund",
        asset_class: "equity_mf",
        invested_amount: 15000,
        current_value: 5500,
        monthly_sip_target: 0,
        last_updated: time,
        valuations: { "2026-12": 5500 },
      },
    ],
    investment_logs: transactions
      .filter((t) => t.linked_investment_id)
      .map((t) => ({
        id: "log-" + t.id,
        investment_id: "fund",
        bank_txn_id: t.id,
        txn_date: t.txn_date,
        type: "buy",
        amount: t.amount,
      })),
  };
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await p.goto("/#data");
  await p
    .locator("input[type=file]")
    .setInputFiles({
      name: "sample.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await button("Replace local data").click();
  await expect(p.getByText("Backup restored.")).toBeVisible();
  await p
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Portfolio" })
    .click();
  for (const [month, value] of [
    ["2027-02", "16500"],
    ["2027-01", "11000"],
  ]) {
    await button("Refresh market values").click();
    const period = p.getByLabel("Valuation month");
    await expect(period).toHaveAttribute("max", "2027-02");
    await period.fill(month);
    await p.getByLabel("Demo index fund", { exact: true }).fill(value);
    await button("Save values").click();
    await expect(p.getByRole("dialog")).toBeHidden();
    await expect(p.locator(".kpis")).toContainText("₹16,500");
  }
  await p.reload();
  await p.getByText("Monthly figures", { exact: true }).click();
  const history = p.locator("details table tbody tr");
  for (const [i, month] of months.entries()) {
    const cells = history.filter({ hasText: month }).locator("td");
    await expect(cells).toHaveText([
      month,
      "₹60,000",
      ["₹21,500", "₹23,500", "₹24,000"][i],
      "₹5,000",
      ["₹5,500", "₹11,000", "₹16,500"][i],
      ["₹64,000", "₹1,01,000", "₹1,37,500"][i],
    ]);
  }
  await expect(p.locator(".kpis")).toContainText("+₹1,500");
  await expect(p.locator(".recharts-area-dot")).toHaveCount(6);
});
