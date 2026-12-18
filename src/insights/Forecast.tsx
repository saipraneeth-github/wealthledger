import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { currency } from "../db";
import { paise } from "../finance";
import { preferences } from "../workspace";
import { Button } from "../components/ui/button";
import { monthName, portfolioSummary, type Data, type overview } from "./model";
import {
  defaults,
  fields,
  keys,
  project,
  validate,
  type Draft,
  type Key,
} from "./projection";
import "./forecast.css";

const money = currency.format;
const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const storage = "forecast.v1";
function read() {
  try {
    const raw = preferences.getItem(storage);
    if (!raw) return { draft: defaults, message: "" };
    const saved: unknown = JSON.parse(raw);
    if (
      saved &&
      typeof saved === "object" &&
      keys.every(
        (k) => typeof (saved as Record<string, unknown>)[k] === "string",
      )
    )
      return { draft: saved as Draft, message: "Loaded saved assumptions." };
  } catch {
    /* Keep the ledger accessible if browser storage fails. */
  }
  return {
    draft: defaults,
    message: "Could not load assumptions. Showing defaults.",
  };
}

type Run = NonNullable<ReturnType<typeof project>>;
function Results({ base, scenario }: { base: Run; scenario: Run }) {
  const [metric, setMetric] = useState<"net" | "cash" | "real">("net");
  const [expanded, setExpanded] = useState(false);
  const rows = scenario.rows.map((r, i) => ({
    ...r,
    baseline: base.rows[i][metric],
    scenario: r[metric],
  }));
  const { end, low, hit, breach, short } = scenario;
  const difference = (paise(end.net) - paise(base.end.net)) / 100;
  const gap = (paise(end.goal) - paise(end.net)) / 100;
  const goal = !!end.goal && metric === "net";
  return (
    <>
      <section className="panel fc-results">
        <div className="fc-hero">
          <div>
            What-if net worth · {monthName(end.month)}
            <strong>{money(end.net)}</strong>
            {money(end.real)} in today’s money
          </div>
          <div>
            Blueprint <b>{money(base.end.net)}</b>
            <br />
            {difference === 0
              ? "Same outcome"
              : money(Math.abs(difference)) +
                (difference > 0 ? " ahead" : " behind")}
          </div>
        </div>
        <div className="fc-pad">
          <div className="fc-row">
            <h2>Compare paths</h2>
            <select
              aria-label="Chart measure"
              value={metric}
              onChange={(e) => setMetric(e.target.value as typeof metric)}
            >
              <option value="net">Net worth</option>
              <option value="real">Today’s rupees</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={rows} margin={{ top: 22, right: 12 }}>
              <CartesianGrid vertical={false} stroke="#dde7e5" />
              <XAxis
                dataKey="month"
                tickFormatter={(v) => v.slice(5) + "/" + v.slice(2, 4)}
                minTickGap={22}
                fontSize={11}
              />
              <YAxis
                tickFormatter={(v) => compact.format(v)}
                width={53}
                fontSize={11}
                domain={["auto", "auto"]}
              />
              <Tooltip
                labelFormatter={(v) => monthName(String(v))}
                formatter={(v) => money(Number(v))}
              />
              <Legend />
              <Line
                name="What-if"
                dataKey="scenario"
                stroke="#00765b"
                strokeWidth={4}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                name="Blueprint"
                dataKey="baseline"
                stroke="#6051b0"
                strokeDasharray="6 4"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              {goal && (
                <Line
                  name="Goal"
                  dataKey="goal"
                  stroke="#ad5700"
                  strokeDasharray="2 4"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
          <p>Overlapping lines indicate matching values.</p>
          <div className="fc-stats">
            <div>
              Lowest what-if cash<b>{money(low.cash)}</b>
              {monthName(low.month)}
            </div>
            <div>
              First below floor
              <b>{breach ? monthName(breach.month) : "Never"}</b>Blueprint ·{" "}
              {base.breach ? monthName(base.breach.month) : "Never"}
            </div>
            <div>
              Reduced SIP<b>{short} months</b>Blueprint · {base.short} months
            </div>
          </div>
          {low.cash < 0 && (
            <p className="fc-alert">
              The what-if plan has a funding gap of up to {money(-low.cash)}.
              Negative cash carries forward without interest.
            </p>
          )}
          {end.goal > 0 && (
            <div className="fc-goal">
              <h2>
                {gap === 0
                  ? "Target met"
                  : (gap > 0 ? "Short by " : "Above target by ") +
                    money(Math.abs(gap))}
              </h2>
              Target of {money(end.goal)} in {monthName(end.month)} after
              inflation.{" "}
              {hit
                ? "First reached in " + monthName(hit.month) + "."
                : "Outside this forecast."}
            </div>
          )}
        </div>
      </section>
      <details
        className="panel fc-pad"
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>Monthly breakdown · {rows.length - 1} months</summary>
        {expanded && (
          <div
            className="fc-scroll"
            tabIndex={0}
            role="region"
            aria-label="Monthly comparison"
          >
            <table>
              <caption>
                What-if balances and flows in rupees. Blueprint and What-if
                compare the selected chart measure.
              </caption>
              <thead>
                <tr>
                  {[
                    "Month",
                    "Blueprint",
                    "What-if",
                    "Cash",
                    "Flow before SIP",
                    "SIP",
                    "Portfolio",
                    "Net worth",
                    "Today’s rupees",
                    ...(end.goal ? ["Goal"] : []),
                  ].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month}>
                    <th scope="row">{r.month}</th>
                    {[
                      r.baseline,
                      r.scenario,
                      r.cash,
                      r.flow,
                      r.invested,
                      r.portfolio,
                      r.net,
                      r.real,
                      ...(end.goal ? [r.goal] : []),
                    ].map((v, i) => (
                      <td key={i}>{money(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </>
  );
}

export function Forecast({
  data,
  report,
  income,
  now,
}: {
  data: Data;
  report: ReturnType<typeof overview>;
  income: number;
  now: string;
}) {
  const [initial] = useState(read);
  const [draft, setDraft] = useState(initial.draft);
  const [message, setMessage] = useState(initial.message);
  const portfolio = useMemo(() => portfolioSummary(data).value, [data]);
  const start = {
    month: now,
    income,
    expense: report.budget,
    investment: report.target,
    cash: report.current.cash,
    portfolio,
  };
  const { errors, plan, valid } = validate(draft, start);
  const base = valid ? project(start, plan, false) : null;
  const scenario = valid ? project(start, plan, true) : null;
  const recent = report.trend.slice(-4, -1);
  const average = (key: "income" | "expense") =>
    Math.round(recent.reduce((s, r) => s + paise(r[key]), 0) / 3) / 100;
  const history = useMemo(
    () =>
      new Set(
        data.transactions
          .filter((t) => t.bucket === "income" || t.bucket === "expense")
          .map((t) => t.txn_date.slice(0, 7)),
      ),
    [data],
  );
  const covered = recent.every((r) => history.has(r.date));
  function change(values: Partial<Draft>) {
    setDraft({ ...draft, ...values });
    setMessage("Unsaved changes.");
  }
  function save(clear = false) {
    try {
      if (clear) {
        preferences.removeItem(storage);
        setDraft(defaults);
      } else preferences.setItem(storage, JSON.stringify(draft));
      setMessage(clear ? "Reset to defaults." : "Saved on this device.");
    } catch {
      setMessage("Storage unavailable. Changes were not saved.");
    }
  }
  function inputs(list: Key[]) {
    return (
      <div className="fc-fields">
        {list.map((k) => (
          <div key={k}>
            <label htmlFor={"fc-" + k}>{fields[k][0]}</label>
            <input
              id={"fc-" + k}
              value={draft[k]}
              inputMode={fields[k][1] < 0 ? "text" : "decimal"}
              maxLength={16}
              aria-invalid={!!errors[k]}
              aria-describedby={errors[k] ? "err-" + k : undefined}
              onChange={(e) => change({ [k]: e.target.value })}
            />
            {errors[k] && <small id={"err-" + k}>{errors[k]}</small>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="fc">
      <h1>Financial forecast</h1>
      <p>
        Compare your <a href="#blueprint">Blueprint</a> with a what-if plan.
        Changes here leave the ledger untouched.
      </p>
      <section className="panel fc-pad">
        <div className="fc-row">
          <h2>Starting point · {monthName(now)}</h2>
          <a href="#dashboard">Review dashboard →</a>
        </div>
        <div className="fc-start">
          {Object.entries({
            Cash: start.cash,
            Portfolio: start.portfolio,
            "Monthly income": income,
            "Monthly expenses": start.expense,
            "Monthly SIP": start.investment,
          }).map(([name, value]) => (
            <div key={name}>
              {name}
              <b>{money(value)}</b>
            </div>
          ))}
        </div>
        {data.holdings.some((h) => h.valuations?.[now] === undefined) && (
          <p className="fc-alert">
            Some holdings use older values or zero.{" "}
            <a href="#portfolio">Update valuations</a>
          </p>
        )}
        {covered ? (
          <div className="fc-row">
            <p>
              Last 3 full months · {money(average("income"))} income and{" "}
              {money(average("expense"))} spending per month, including
              unverified rows.
            </p>
            <Button
              variant="outline"
              onClick={() =>
                change({
                  earnings: (average("income") - income).toFixed(2),
                  spending: (average("expense") - start.expense).toFixed(2),
                })
              }
            >
              Use recent averages
            </Button>
          </div>
        ) : (
          <p>
            Import income or spending for each of the last three full months to
            compare recent averages.
          </p>
        )}
      </section>
      <div className="fc-layout">
        <section className="panel fc-pad">
          <h2>Shared assumptions</h2>
          <p>Annual rates are illustrative. Enter 0 to switch off the goal.</p>
          {inputs(["years", "inflation", "growth", "rate", "reserve", "goal"])}
          <h2>What if?</h2>
          <p>
            Enter monthly changes to your Blueprint. Use a minus sign for cuts.
            A pay break starts next month.
          </p>
          {inputs(["earnings", "spending", "sip", "pause", "purchase", "due"])}
          <div className="fc-row">
            <Button disabled={!base || !scenario} onClick={() => save()}>
              Save assumptions
            </Button>
            <Button variant="outline" onClick={() => save(true)}>
              Reset
            </Button>
          </div>
          <p role="status">{message}</p>
          <p>
            Device only · excluded from sync and backups. Reset clears saved
            assumptions. Month 1 always means next month.
          </p>
        </section>
        <div className="fc-output">
          {base && scenario ? (
            <Results base={base} scenario={scenario} />
          ) : (
            <p className="panel fc-pad fc-alert" role="alert">
              {valid
                ? "Balances exceed precise calculation limits. Reduce rates, amounts or years."
                : "Check the highlighted assumptions to see results."}
            </p>
          )}
          <details className="panel fc-pad">
            <summary>How the forecast works</summary>
            <p>
              Cash includes opening balances and transactions through this
              month. Holdings use latest values. Future ledger entries are
              excluded. Recent averages exclude self-transfers and investments.
              Check for missing statements before using them.
            </p>
            <p>
              Next month starts with adjusted monthly income and expenses. Both
              change every 12 months. Expenses include monthly provision for
              quarterly and annual bills. A one-off cost is paid in the selected
              month at the amount entered.
            </p>
            <p>
              The portfolio earns a constant effective return compounded
              monthly. The fixed SIP moves available cash above the floor into
              investments at month end. Expenses can still breach the floor. The
              model assumes no asset sales, cash interest, borrowing costs, fees
              or taxes.
            </p>
            <p>
              Today’s rupees discount net worth by inflation. The goal grows at
              that same rate and is never withdrawn. Values are estimates,
              rounded monthly to the nearest paise.
            </p>
          </details>
        </div>
      </div>
    </div>
  );
}
