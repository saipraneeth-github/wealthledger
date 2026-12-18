import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChevronLeft,
  ChevronRight,
  Wallet,
  ChartPie,
  Landmark,
  TrendingUp,
  Percent,
  Target,
  ArrowUpRight,
} from "lucide-react";
import { db, currency } from "../db";
import { Button } from "../components/ui/button";
import {
  today,
  shift,
  monthName,
  overview,
  portfolioSummary,
  percent,
  type Data,
} from "./model";
import { CashChart, Spending } from "./Charts";
import { Portfolio } from "./Portfolio";
import { Forecast } from "./Forecast";
import "./insights.css";

const money = currency.format;
const signs = (n: number) => (n > 0 ? "+" : "");
function KPIs({
  data,
  report,
  portfolio,
}: {
  data: Data;
  report: ReturnType<typeof overview>;
  portfolio: boolean;
}) {
  const s = portfolioSummary(data);
  const metrics = [
    {
      title: "Net worth",
      value: money(s.net),
      icon: Wallet,
      hint: "Cash " + money(s.cash),
    },
    {
      title: "Total invested",
      value: money(s.invested),
      icon: Landmark,
      hint: "Across " + data.holdings.length + " holdings",
    },
    {
      title: "Current value",
      value: money(s.value),
      icon: ChartPie,
      hint: "Latest market values",
    },
    {
      title: "Gain / loss",
      value: s.missing.length ? "Pending" : signs(s.gain) + money(s.gain),
      icon: TrendingUp,
      hint: s.missing.length ? "Valuation needed" : percent(s.returns),
      loss: s.gain < 0 && !s.missing.length,
    },
    ...(portfolio
      ? []
      : [
          {
            title: "Savings rate",
            value: percent(report.savings),
            icon: Percent,
            hint: "After expenses",
          },
          {
            title: "Budget adherence",
            value: percent(report.adherence),
            icon: Target,
            hint: "Expense categories",
          },
        ]),
  ];
  const stale = data.holdings.filter(
    (h) => !(today().slice(0, 7) in (h.valuations ?? {})),
  ).length;
  return (
    <>
      <div className={"kpis " + (portfolio ? "four" : "")}>
        {metrics.map(({ title, value, icon: Icon, hint, loss }) => (
          <div className="panel metric" key={title}>
            <div>
              <Icon size={16} />
              {title}
            </div>
            <strong className={loss ? "loss" : ""}>{value}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>
      {!!stale && (
        <div className="warning">
          {stale} holding(s) need a market value this month. Net worth uses the
          last recorded value or zero for unvalued holdings.{" "}
          <a href="#portfolio">View portfolio</a>
        </div>
      )}
    </>
  );
}

function Breakdown({ report }: { report: ReturnType<typeof overview> }) {
  const [investment, setInvestment] = useState(false);
  const rows = investment ? report.investments : report.expenses;
  return (
    <section className="panel card">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <h2>Plan vs. actual</h2>
        <div className="switch">
          {["Expenses", "Investments"].map((name, i) => (
            <button
              key={name}
              aria-pressed={investment === !!i}
              onClick={() => setInvestment(!!i)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div className="wide">
          <table className="responsive">
            <thead>
              <tr>
                {[
                  "Category",
                  "Planned",
                  "Actual",
                  "Variance",
                  "Variance %",
                  "Status",
                ].map((n) => (
                  <th key={n}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td data-label="Category">{r.name}</td>
                  <td data-label="Planned">{money(r.planned)}</td>
                  <td data-label="Actual">{money(r.actual)}</td>
                  <td data-label="Variance">
                    {signs(r.variance) + money(r.variance)}
                  </td>
                  <td data-label="Variance %">
                    {r.pct === null ? "—" : signs(r.pct) + percent(r.pct)}
                  </td>
                  <td data-label="Status">
                    <span className={"badge " + r.status}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4">No amounts recorded for these categories yet.</p>
      )}
      <p className="mt-3">
        Variance is actual minus planned.{" "}
        {investment
          ? "A target is met at 100% and flagged for review from 90% to below 100%."
          : "Warning starts at 90% of the budget. Spending above 100% is over budget."}
      </p>
    </section>
  );
}
function Dashboard({
  report,
  month,
  income,
}: {
  report: ReturnType<typeof overview>;
  month: string;
  income: number;
}) {
  const { current, surplus, unverified, funds } = report;
  return (
    <>
      <section className="flowbar">
        <div>
          <p>{surplus < 0 ? "Monthly shortfall" : "Unallocated surplus"}</p>
          <strong>{money(Math.abs(surplus))}</strong>
          <small>{monthName(month)}</small>
        </div>
        {(
          [
            ["Income", current.income, income],
            ["Expenses", current.expense, report.budget],
            ["Investments", current.investment, report.target],
          ] as const
        ).map(([label, value, planned]) => (
          <div key={label}>
            <p>{label}</p>
            <strong>{money(value)}</strong>
            <small>Planned {money(planned)}</small>
          </div>
        ))}
      </section>
      <div className="flex flex-wrap gap-2 justify-between items-center">
        <p>
          {report.monthly.length
            ? report.monthly.length +
              " transactions · " +
              unverified +
              " unverified included"
            : "No bank transactions in this month. Actuals show zero."}
        </p>
        <a className="inline-flex gap-1 items-center" href="#transactions">
          {report.monthly.length ? "Review transactions" : "Import a statement"}
          <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="pair">
        <CashChart trend={report.trend} />
        <Spending rows={report.expenses} />
      </div>
      <Breakdown report={report} />
      <section className="panel card">
        <h2>Annual sinking funds</h2>
        <p>
          January through {monthName(month)} · quarterly budgets are counted
          four times a year.
        </p>
        {!funds.length ? (
          <p className="mt-4">
            Set annual or quarterly amounts in your{" "}
            <a href="#blueprint">blueprint</a>.
          </p>
        ) : (
          <div className="funds">
            {funds.map((f) => (
              <div key={f.name}>
                <div className="flex justify-between gap-3">
                  <strong>{f.name}</strong>
                  <span>{percent(f.pct)}</span>
                </div>
                <progress
                  aria-label={f.name}
                  value={Math.min(100, Math.max(0, f.pct))}
                  max={100}
                  className={f.pct > 100 ? "over" : ""}
                />
                <p>
                  {money(f.spent)} spent of {money(f.budget)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
      <details className="panel card">
        <summary>How these figures are calculated</summary>
        <p className="mt-3">
          The first four figures use the latest balances across all accounts and
          holdings. Net worth includes signed opening balances and every bank
          movement, plus market values. Import both sides of internal transfers
          for accurate balances.
        </p>
        <p>
          Monthly figures use all bank rows, including unverified ones.
          Transfers are excluded from cash flow. Expense credits reduce
          spending. Surplus is income less expenses and net investment payments.
          Savings rate is income less expenses, divided by income.
        </p>
        <p>
          Budget adherence starts at 100% and deducts overspending across
          expense categories as a share of the total budget, down to zero.
          Current blueprint amounts apply to all months. A dash indicates an
          undefined rate.
        </p>
      </details>
    </>
  );
}
export default function Insights({
  forecast,
  month,
  setMonth,
  portfolio,
  income,
}: {
  portfolio: boolean;
  month: string;
  setMonth: (value: string) => void;
  income: number;
  forecast: boolean;
}) {
  const now = today().slice(0, 7);

  const data = useLiveQuery(
    () =>
      db.transaction("r", db.tables, async () => ({
        accounts: await db.accounts.toArray(),
        budgets: await db.planned_budgets.toArray(),
        transactions: await db.transactions.toArray(),
        holdings: await db.investments.toArray(),
        logs: await db.investment_logs.toArray(),
      })),
    [],
  );
  const report = useMemo(
    () => (data ? overview(data, portfolio || forecast ? now : month) : undefined),
    [data, portfolio, forecast, month, now],
  );
  if (!data || !report) return <p>Reading your ledger…</p>;
  if (forecast) return <Forecast data={data} report={report} income={income} now={now} />;
  return (
    <div className="insights">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1>{portfolio ? "Investment portfolio" : "Financial dashboard"}</h1>
          <p>
            {portfolio
              ? "Track invested capital, monthly purchases and market values."
              : "Latest balances and your monthly plan against bank activity."}
          </p>
        </div>
        {!portfolio && (
          <div className="month">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous month"
              disabled={month <= "1900-01"}
              onClick={() => setMonth(shift(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <input
              type="month"
              aria-label="Report month"
              min="1900-01"
              max="9999-12"
              value={month}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  setMonth(e.target.value);
              }}
            />
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next month"
              disabled={month >= "9999-12"}
              onClick={() => setMonth(shift(month, 1))}
            >
              <ChevronRight />
            </Button>
            {month !== now && (
              <Button variant="ghost" size="sm" onClick={() => setMonth(now)}>
                Today
              </Button>
            )}
          </div>
        )}
      </div>
      <KPIs report={report} data={data} portfolio={portfolio} />
      {portfolio ? (
        <Portfolio data={data} trend={report.trend} />
      ) : (
        <Dashboard month={month} report={report} income={income} />
      )}
    </div>
  );
}
