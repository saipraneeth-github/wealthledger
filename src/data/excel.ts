import * as XLSX from "xlsx";
import { paise } from "../finance";
import { overview, portfolioSummary, monthName } from "../insights/model";
import { classes, buckets } from "../bank/ledger";
import { download, type Snapshot } from "./snapshot";
const rupees = '"₹"#,##0.00;[Red]("₹"#,##0.00); "₹"0.00';
const percentage = "0.0%;[Red](0.0%);0.0%";
type Cell = string | number | boolean | null;
export function workbook(s: Snapshot, month: string) {
  const data = {
    ...s,
    budgets: s.planned_budgets,
    holdings: s.investments,
    logs: s.investment_logs,
  };
  const report = overview(data, month);
  const p = portfolioSummary(data);
  const book = XLSX.utils.book_new();
  const accounts = new Map(s.accounts.map((a) => [a.id, a.name]));
  const holdings = new Map(s.investments.map((h) => [h.id, h.name]));
  function sheet(
    name: string,
    rows: Cell[][],
    widths: number[],
    cash: number[] = [],
    percent: number[] = [],
  ) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths.map((wch) => ({ wch }));
    ws["!rows"] = [{ hpt: 25 }];
    if (rows.length > 1 && name !== "Summary")
      ws["!autofilter"] = { ref: ws["!ref"]! };
    rows.forEach((row, r) =>
      row.forEach((v, c) => {
        if (typeof v === "string" && v.length > 32767)
          throw Error("Cell too long");
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (typeof v === "number" && cell)
          cell.z = percent.includes(c)
            ? percentage
            : cash.includes(c)
              ? rupees
              : "General";
      }),
    );
    XLSX.utils.book_append_sheet(book, ws, name);
    return ws;
  }
  const summary = sheet(
    "Summary",
    [
      ["WealthLedger", monthName(month), "Scope"],
      ["Net worth", p.net, "Latest balances"],
      ["Net account balance", p.cash, "All accounts"],
      ["Total invested", p.invested, "All holdings"],
      ["Portfolio value", p.value, "Latest recorded values"],
      [
        "Gain / loss",
        p.missing.length ? null : p.gain,
        p.missing.length ? "Valuations incomplete" : "All holdings",
      ],
      ["Expected income", s.income, "Monthly blueprint"],
      ["Actual income", report.current.income, "Selected month"],
      ["Expenses", report.current.expense, "Net of refunds"],
      ["Investments", report.current.investment, "Net bank payments"],
      ["Unallocated surplus", report.surplus, "Selected month"],
      [
        "Savings rate",
        report.savings === null ? null : report.savings / 100,
        "Selected month",
      ],
      [
        "Budget adherence",
        report.adherence === null ? null : report.adherence / 100,
        "Selected month",
      ],
      ["Unverified transactions", report.unverified, "Included in actuals"],
      ["", "", ""],
      ["Account", "Opening balance", "Type"],
      ...s.accounts.map((a) => [a.name, a.opening_balance, a.type]),
    ],
    [32, 24, 34],
    [1],
  );
  for (const cell of ["B12", "B13"])
    if (summary[cell]) summary[cell].z = percentage;
  summary.B14.z = "0";
  sheet(
    "All_Transactions",
    [
      [
        "Date",
        "Account",
        "Original description",
        "Merchant",
        "Debit",
        "Credit",
        "Category",
        "Bucket",
        "Holding",
        "Verified",
        "Notes",
        "Transaction ID",
      ],
      ...[...s.transactions]
        .sort((a, b) => b.txn_date.localeCompare(a.txn_date))
        .map((t) => [
          t.txn_date,
          accounts.get(t.account_id)!,
          t.raw_description,
          t.clean_merchant,
          t.type === "debit" ? t.amount : null,
          t.type === "credit" ? t.amount : null,
          t.category,
          buckets[t.bucket],
          holdings.get(t.linked_investment_id ?? "") ?? "",
          t.is_verified,
          t.notes,
          t.id,
        ]),
    ],
    [15, 23, 56, 30, 18, 18, 26, 19, 26, 12, 42, 40],
    [4, 5],
  );
  sheet(
    "Plan_vs_Actual",
    [
      [
        "Month",
        "Type",
        "Category",
        "Planned",
        "Actual",
        "Variance",
        "Variance %",
        "Status",
      ],
      ...[report.expenses, report.investments].flatMap((rows, i) =>
        rows.map((r) => [
          month,
          i ? "Investment" : "Expense",
          r.name,
          r.planned,
          r.actual,
          r.variance,
          r.pct === null ? null : r.pct / 100,
          r.status,
        ]),
      ),
    ],
    [14, 17, 30, 19, 19, 19, 15, 14],
    [3, 4, 5],
    [6],
  );
  sheet(
    "Investments",
    [
      [
        "Holding",
        "Asset class",
        "Invested",
        "Current value",
        "Gain / loss",
        "Return",
        "SIP target",
        "Last valuation",
        "Last updated",
      ],
      ...s.investments.map((h) => {
        const date = Object.keys(h.valuations ?? {})
          .sort()
          .at(-1);
        const pending = !date && !h.current_value;
        const gain = paise(h.current_value) - paise(h.invested_amount);
        return [
          h.name,
          classes[h.asset_class],
          h.invested_amount,
          pending ? null : h.current_value,
          pending ? null : gain / 100,
          pending || !h.invested_amount
            ? null
            : gain / paise(h.invested_amount),
          h.monthly_sip_target,
          date ?? "Pending",
          h.last_updated,
        ];
      }),
    ],
    [31, 26, 18, 18, 18, 15, 18, 18, 29],
    [2, 3, 4, 6],
    [5],
  );
  return book;
}
export function exportExcel(s: Snapshot, month: string) {
  const bytes = XLSX.write(workbook(s, month), {
    bookType: "xlsx",
    type: "array",
    compression: true,
  });
  download(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "WealthLedger-" + month + ".xlsx",
  );
}
