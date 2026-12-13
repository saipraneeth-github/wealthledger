import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Legend,
} from "recharts";
import { currency, type Investment } from "../db";
import { classes } from "../bank/ledger";
import { paise } from "../finance";
import { percent, ratio, type overview } from "./model";
type Report = ReturnType<typeof overview>;
const teal = "#078673",
  gold = "#e99b43",
  purple = "#8670cb";
const palette = [teal, purple, gold, "#498cc2", "#de7581", "#78bca9"];
const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const format = (value: unknown) => currency.format(Number(value));
const axis = {
  tickLine: false,
  axisLine: false,
  fontSize: 11,
  stroke: "#617383",
};
const y = (
  <YAxis {...axis} width={60} tickFormatter={(n) => "₹" + compact.format(n)} />
);
const grid = (
  <CartesianGrid stroke="#e8eff0" vertical={false} strokeDasharray="4 4" />
);
const tip = (
  <Tooltip
    formatter={format}
    cursor={{ fill: "#ecf6f5" }}
    contentStyle={{ borderRadius: 10, fontSize: 12 }}
  />
);
const legend = (
  <Legend
    iconSize={9}
    iconType="circle"
    wrapperStyle={{ fontSize: 12, paddingTop: 12 }}
  />
);
export function CashChart({ trend }: { trend: Report["trend"] }) {
  return (
    <section className="panel card">
      <h2>Cash flow</h2>
      <p>Monthly bank activity · trailing 12 months</p>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trend} barGap={1}>
            {grid}
            <XAxis dataKey="name" {...axis} minTickGap={8} />
            {y}
            {tip}
            {legend}
            <Bar
              isAnimationActive={false}
              dataKey="income"
              name="Income"
              fill={teal}
              radius={[3, 3, 0, 0]}
            />
            <Bar
              isAnimationActive={false}
              dataKey="expense"
              name="Expenses"
              fill={gold}
              radius={[3, 3, 0, 0]}
            />
            <Bar
              isAnimationActive={false}
              dataKey="investment"
              name="Investments"
              fill={purple}
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <History trend={trend} />
    </section>
  );
}
export function Spending({ rows }: { rows: Report["expenses"] }) {
  return (
    <section className="panel card">
      <h2>Spending by category</h2>
      <p>Largest six categories · see the full breakdown below</p>
      {!rows.length ? (
        <div className="empty">
          Enter amounts in your <a href="#blueprint">blueprint</a> to start
          comparing.
        </div>
      ) : (
        <div className="plot">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              layout="vertical"
              data={rows.slice(0, 6)}
              barSize={10}
              barGap={2}
            >
              <CartesianGrid
                stroke="#e8eff0"
                horizontal={false}
                strokeDasharray="4 4"
              />
              <XAxis
                type="number"
                {...axis}
                tickFormatter={(n) => "₹" + compact.format(n)}
              />
              <YAxis
                type="category"
                width={95}
                dataKey="name"
                {...axis}
                tickFormatter={(s) =>
                  s.length > 15 ? s.slice(0, 13) + "…" : s
                }
              />
              {tip}
              {legend}
              <Bar
                isAnimationActive={false}
                dataKey="planned"
                name="Planned"
                fill="#adc9ce"
                radius={3}
              />
              <Bar
                isAnimationActive={false}
                dataKey="actual"
                name="Actual"
                fill={teal}
                radius={3}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
function History({ trend }: { trend: Report["trend"] }) {
  return (
    <details>
      <summary>Monthly figures</summary>
      <div className="wide">
        <table>
          <thead>
            <tr>
              {[
                "Month",
                "Income",
                "Expenses",
                "Investments",
                "Portfolio",
                "Net worth",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trend.map((t) => (
              <tr key={t.date}>
                <td>{t.date}</td>
                {[t.income, t.expense, t.investment, t.portfolio, t.net].map(
                  (v, i) => (
                    <td key={i}>{v === null ? "—" : format(v)}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
export function Growth({ trend }: { trend: Report["trend"] }) {
  return (
    <section className="panel card">
      <h2>Wealth over time</h2>
      <p>Monthly marks · gaps indicate missing values</p>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={trend}>
            {grid}
            <XAxis dataKey="name" {...axis} minTickGap={8} />
            {y}
            {tip}
            {legend}
            <Area
              isAnimationActive={false}
              type="linear"
              dataKey="net"
              name="Net worth"
              stroke={teal}
              strokeWidth={2}
              fill={teal}
              fillOpacity={0.12}
              dot={{ r: 3 }}
            />
            <Area
              isAnimationActive={false}
              type="linear"
              dataKey="portfolio"
              name="Portfolio"
              stroke={purple}
              strokeWidth={2}
              fill={purple}
              fillOpacity={0.08}
              dot={{ r: 3 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <History trend={trend} />
    </section>
  );
}
export function Allocation({ holdings }: { holdings: Investment[] }) {
  const slices = Object.entries(classes)
    .map(([key, name], i) => ({
      name,
      fill: palette[i],
      value:
        holdings
          .filter((h) => h.asset_class === key)
          .reduce((n, h) => n + paise(h.current_value), 0) / 100,
    }))
    .filter((s) => s.value > 0);
  const total = slices.reduce((n, s) => n + s.value, 0);
  return (
    <section className="panel card">
      <h2>Asset allocation</h2>
      <p>Share of latest recorded market value</p>
      {!total ? (
        <div className="empty">Add market values to see your allocation.</div>
      ) : (
        <div className="allocation">
          <div style={{ height: 215, minWidth: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  isAnimationActive={false}
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="60%"
                  outerRadius="90%"
                  paddingAngle={slices.length > 1 ? 2 : 0}
                />
                <Tooltip formatter={format} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div>
            {slices.map((s) => (
              <div
                key={s.name}
                className="flex items-center gap-2 my-3 text-xs"
              >
                <i
                  className="size-2.5 rounded-full"
                  style={{ background: s.fill }}
                />
                {s.name}
                <strong className="ml-auto">
                  {percent(ratio(s.value, total))}
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
