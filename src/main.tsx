import { preferences, scopedKey } from "./workspace";
import { createRoot } from "react-dom/client";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeIndianRupee,
  Check,
  Plus,
  Trash2,
  House,
  ShoppingBasket,
  Zap,
  Car,
  Utensils,
  ShoppingBag,
  HeartPulse,
  Landmark,
  CalendarDays,
  TrendingUp,
  Wallet,
  Tags,
  Pencil,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { budget, calculate, currency, db, groups, type Budget } from "./db";
import "./style.css";
import "./shell.css";
import Shell from "./Shell";
import { today } from "./insights/model";
const SyncPage = lazy(() => import("./data/SyncPage"));

const icons: LucideIcon[] = [
  House,
  ShoppingBasket,
  Zap,
  Car,
  Utensils,
  ShoppingBag,
  HeartPulse,
  Landmark,
];
const tabs = [Wallet, CalendarDays, TrendingUp];
const labels = [
  "Monthly expenses",
  "Irregular expenses",
  "Investments",
  "Unallocated",
];
const colors = ["#109c80", "#f4b54e", "#8980dd", "#e5ebef"];
const money = (n: number) => currency.format(n);
import { Accounts } from "./Accounts";
import { plan, groupOf } from "./finance";

const Bank = lazy(() => import("./bank/Bank"));
const Insights = lazy(() => import("./insights/Insights"));
function App({ initial }: { initial: Budget[] }) {
  const [page, setPage] = useState(location.hash);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [sync, setSync] = useState("Local only");
  const [visited, setVisited] = useState(location.hash === "#data");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  async function exportFile() {
    setExporting(true);
    setExportError(false);
    try {
      const [{ snapshot }, { exportExcel }] = await Promise.all([
        import("./data/snapshot"),
        import("./data/excel"),
      ]);
      exportExcel(await snapshot(db), month);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }
  const accountsPage = page === "#accounts";
  const bankPage = page === "#transactions";
  const insightsPage = ["#dashboard", "#portfolio", "#forecast"].includes(page);
  const [rows, setRows] = useState(initial);
  const [income, setIncome] = useState(
    Number(preferences.getItem("monthlyIncome") || 0),
  );
  const [group, setGroup] = useState(0);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [status, setStatus] = useState("Saved on device");
  const [error, setError] = useState("");
  const { totals, used, left, annualLeft } = plan(rows, income);
  const activeDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function navigate() {
      setPage(location.hash);
      if (location.hash === "#data") setVisited(true);
    }
    function sync(e: StorageEvent) {
      if (e.key === scopedKey("monthlyIncome"))
        setIncome(Number(preferences.getItem("monthlyIncome") || 0));
    }
    async function reload() {
      setRows(await db.planned_budgets.toArray());
      setIncome(Number(preferences.getItem("monthlyIncome") || 0));
      setEditing(null);
    }
    window.addEventListener("ledger-updated", reload);
    window.addEventListener("hashchange", navigate);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("ledger-updated", reload);
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("storage", sync);
    };
  }, []);
  function closeCategory() {
    activeDialog.current?.close();
    setEditing(null);
  }
  let offset = 0;
  const stops = totals.map((value, i) => {
    const start = offset;
    offset += (100 * value) / Math.max(income, used, 0.01);
    return colors[i] + " " + start + "% " + offset + "%";
  });
  async function save(next: Budget[], deleted?: string) {
    setRows(next);
    setStatus("Saving…");
    try {
      if (deleted) await db.planned_budgets.delete(deleted);
      else
        await db.planned_budgets.bulkPut(
          next.filter((row) => !rows.includes(row)),
        );
      setStatus("Saved on device");
    } catch {
      setStatus("Save failed");
      setRows(await db.planned_budgets.toArray().catch(() => rows));
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const category = editing.category.trim();
    if (
      !category ||
      rows.some(
        (r) =>
          r.id !== editing.id &&
          groupOf(r) === group &&
          r.category.toLowerCase() === category.toLowerCase(),
      )
    ) {
      setError("Enter a unique category name.");
      return;
    }
    const next = calculate({ ...editing, category });
    save(
      rows.some((r) => r.id === next.id)
        ? rows.map((r) => (r.id === next.id ? next : r))
        : [...rows, next],
    );
    closeCategory();
  }
  return (
    <>
      <Shell
        page={page}
        month={month}
        status={status}
        sync={sync}
        exporting={exporting}
        exportFile={exportFile}
      />
      <main className="wrap" id="content" tabIndex={-1}>
        {exportError && (
          <p role="alert" className="mb-4 text-red-700">
            Excel export failed. Check the ledger data or try a JSON backup.
          </p>
        )}
        {visited && (
          <div hidden={page !== "#data"}>
            <Suspense fallback={<p>Loading data tools...</p>}>
              <SyncPage
                month={month}
                setMonth={setMonth}
                exportFile={exportFile}
                exporting={exporting}
                setSync={setSync}
              />
            </Suspense>
          </div>
        )}
        {page === "#data" ? null : insightsPage ? (
          <Suspense fallback={<p>Loading financial overview…</p>}>
            <Insights
              month={month}
              setMonth={setMonth}
              portfolio={page === "#portfolio"}
              forecast={page === "#forecast"}
              income={income}
            />
          </Suspense>
        ) : bankPage ? (
          <Suspense fallback={<p>Loading transactions…</p>}>
            <Bank />
          </Suspense>
        ) : accountsPage ? (
          <Accounts />
        ) : (
          <>
            <h1>Financial blueprint</h1>
            <p>Plan your monthly income, expenses and investment targets.</p>
            <section className="banner">
              <label htmlFor="income" className="flex items-center gap-2">
                <BadgeIndianRupee size={19} /> Expected monthly income
              </label>
              <div className="flex items-center gap-3 mt-2 text-3xl font-semibold">
                ₹
                <input
                  id="income"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  max="99999999999.99"
                  placeholder="0"
                  value={income || ""}
                  onChange={(e) => {
                    if (!e.target.validity.valid) return;
                    const value = Number(e.target.value);
                    setIncome(value);
                    try {
                      preferences.setItem("monthlyIncome", String(value));
                    } catch {
                      setStatus("Save failed");
                    }
                  }}
                />
              </div>
            </section>
            <div className="grid gap-6 items-start lg:grid-cols-[1.9fr_1fr]">
              <section className="panel">
                <nav aria-label="Budget categories">
                  {groups.map((name, i) => {
                    const Icon = tabs[i];
                    return (
                      <button
                        key={name}
                        aria-pressed={i === group}
                        onClick={() => setGroup(i)}
                      >
                        <Icon size={17} />
                        {name}
                      </button>
                    );
                  })}
                </nav>
                <div className="px-4 sm:px-6 pb-4">
                  {group === 1 && (
                    <p className="text-sm mt-4">
                      Enter each bill in full. Select its name to change how
                      often you pay it.
                    </p>
                  )}
                  <div className="head">
                    <span>{group === 2 ? "Asset class" : "Category"}</span>
                    <span>
                      {group === 1 ? "Amount per bill" : "Monthly amount"}
                    </span>
                  </div>
                  {rows
                    .filter((r) => groupOf(r) === group)
                    .map((row) => {
                      const Icon =
                        group === 0
                          ? icons[Number(row.id.split("-")[2])] || Tags
                          : tabs[group];
                      return (
                        <div className="entry" key={row.id}>
                          <button
                            className="flex items-center gap-3 text-left min-w-0 group"
                            title="Edit category"
                            onClick={() => {
                              setError("");
                              setEditing(row);
                            }}
                          >
                            <i>
                              <Icon size={18} />
                            </i>
                            <span className="break-words min-w-0">
                              {row.category}
                              {group === 1 && (
                                <small className="block text-slate-500">
                                  {row.frequency === "annual"
                                    ? "Annual"
                                    : "Quarterly"}{" "}
                                  · {money(row.monthly_equivalent)}/mo
                                </small>
                              )}
                            </span>
                            <Pencil
                              size={13}
                              className="hidden sm:block opacity-0 group-hover:opacity-60"
                            />
                          </button>
                          <label className="amount">
                            ₹
                            <input
                              aria-label={row.category}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              max="99999999999.99"
                              placeholder="0"
                              value={row.planned_amount || ""}
                              onChange={(e) => {
                                if (e.target.validity.valid)
                                  save(
                                    rows.map((r) =>
                                      r.id === row.id
                                        ? calculate({
                                            ...r,
                                            planned_amount: Number(
                                              e.target.value,
                                            ),
                                          })
                                        : r,
                                    ),
                                  );
                              }}
                            />
                          </label>
                        </div>
                      );
                    })}
                  <Button
                    className="mt-3"
                    variant="ghost"
                    onClick={() => {
                      setError("");
                      setEditing(budget(group, ""));
                    }}
                  >
                    <Plus />
                    Add category
                  </Button>
                </div>
              </section>
              <aside className="panel p-6">
                <h2>Monthly allocation</h2>
                <div
                  className="ringChart"
                  style={{
                    background:
                      "conic-gradient(" +
                      [...stops, colors[3] + " 0%"].join(",") +
                      ")",
                  }}
                >
                  <div>
                    <b>
                      {income ? Math.round((used / income) * 100) + "%" : "—"}
                    </b>
                    Allocated
                  </div>
                </div>
                {labels.map((label, i) => (
                  <div
                    key={label}
                    className="flex gap-3 items-center my-4 text-slate-600"
                  >
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: colors[i] }}
                    />
                    {i === 3 && left < 0 ? "Over budget" : label}
                    <strong className="ml-auto text-slate-900">
                      {money(totals[i] ?? Math.abs(left))}
                    </strong>
                  </div>
                ))}
                <div className={"summary " + (left < 0 ? "negative" : "")}>
                  <span>
                    {left < 0 ? "Monthly shortfall" : "Monthly surplus"}
                  </span>
                  <strong>{money(Math.abs(left))}</strong>
                </div>
                <p className="text-xs mt-4 leading-5">
                  Set aside one twelfth of annual bills and one third of
                  quarterly bills each month.
                </p>
                <div className="border-t border-slate-200 mt-4 pt-4 flex justify-between">
                  <span>Yearly {annualLeft < 0 ? "shortfall" : "surplus"}</span>
                  <strong>{money(Math.abs(annualLeft))}</strong>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
      {editing && (
        <dialog
          aria-label="Category details"
          ref={(el) => {
            activeDialog.current = el;
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => closeCategory()}
        >
          <form onSubmit={submit} className="grid gap-5">
            <h2 className="flex justify-between">
              Category details
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close"
                onClick={() => closeCategory()}
              >
                <X />
              </Button>
            </h2>
            <label>
              Name
              <input
                required
                autoFocus
                value={editing.category}
                onChange={(e) =>
                  setEditing({ ...editing, category: e.target.value })
                }
              />
            </label>
            {group === 1 && (
              <label>
                Frequency
                <select
                  value={editing.frequency}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      frequency:
                        e.target.value === "annual" ? "annual" : "quarterly",
                    })
                  }
                >
                  <option value="annual">Annual</option>
                  <option value="quarterly">Quarterly</option>
                </select>
              </label>
            )}
            <label>
              {editing.frequency === "annual"
                ? "Annual"
                : editing.frequency === "quarterly"
                  ? "Quarterly"
                  : "Monthly"}{" "}
              amount (₹)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="99999999999.99"
                step="0.01"
                value={editing.planned_amount || ""}
                onChange={(e) => {
                  if (e.target.validity.valid)
                    setEditing({
                      ...editing,
                      planned_amount: Number(e.target.value),
                    });
                }}
              />
            </label>
            <label>
              Notes
              <input
                value={editing.notes}
                onChange={(e) =>
                  setEditing({ ...editing, notes: e.target.value })
                }
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="flex justify-between">
              {rows.some((r) => r.id === editing.id) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (
                      confirm("Remove this category and its planned amount?")
                    ) {
                      save(
                        rows.filter((r) => r.id !== editing.id),
                        editing.id,
                      );
                      closeCategory();
                    }
                  }}
                >
                  <Trash2 />
                  Remove
                </Button>
              )}
              <Button className="ml-auto">
                <Check />
                Save category
              </Button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
import { Login, Welcome, watchLogout, signOut } from "./Login";
import { idleLock, rememberTab } from "./security/Unlock";
import type { Cipher } from "./security/crypto";
import { bindWorkspace, demoKey, type Identity } from "./workspace";
import { openWorkspace } from "./db";
const root = createRoot(document.getElementById("root")!);
async function start(user: Identity | null, key?: Cipher) {
  try {
    const name = await bindWorkspace(user, key);
    if (user) sessionStorage.removeItem(demoKey);
    else sessionStorage.setItem(demoKey, "active");
    watchLogout();
    if (key) {
      idleLock(signOut);
      window.addEventListener("pagehide", () => key.destroy());
    }
    const initial = await openWorkspace(name, key);
    if (user) rememberTab(name, user);
    function enter() {
      preferences.setItem("introduced", "1");
      root.render(<App initial={initial} />);
    }
    if (user && !preferences.getItem("introduced"))
      root.render(<Welcome done={enter} />);
    else enter();
  } catch {
    root.render(
      <p role="alert">
        Unable to open WealthLedger. Close other tabs, check browser storage and
        reload. Keep your site data intact.
      </p>,
    );
  }
}
if (sessionStorage.getItem(demoKey) === "active") void start(null);
else root.render(<Login start={start} />);
