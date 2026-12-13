import { useState, useRef, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { currency, db, type Investment } from "../db";
import { Button } from "../components/ui/button";
import { classes } from "../bank/ledger";
import {
  today,
  percent,
  ratio,
  monthName,
  type Data,
  type overview,
} from "./model";
import {
  amount,
  HoldingError,
  markValues,
  removeHolding,
  saveHolding,
} from "./holdings";
import { Allocation, Growth } from "./Charts";
import { paise } from "../finance";

type Editor =
  | { kind: "marks"; holdings: Investment[] }
  | { kind: "holding"; item?: Investment };
const money = currency.format;
const latest = (h: Investment) =>
  Object.keys(h.valuations ?? {})
    .sort()
    .at(-1);
const numberProps = {
  type: "number",
  step: "0.01",
  min: "0",
  inputMode: "decimal" as const,
  required: true,
};
function EditorDialog({
  editor,
  close,
}: {
  editor: Editor;
  close: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const marks = editor.kind === "marks";
  const item = editor.kind === "holding" ? editor.item : undefined;
  const [month, setMonth] = useState(today().slice(0, 7));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function finish(message = "") {
    ref.current?.close();
    close(message);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      if (editor.kind === "marks") {
        const values = editor.holdings
          .filter((h) => form.get(h.id) !== "")
          .map((holding) => ({ holding, value: amount(form.get(holding.id)) }));
        await markValues(db, month, values);
        finish("Market values saved for " + monthName(month) + ".");
      } else {
        await saveHolding(
          db,
          {
            name: String(form.get("name")),
            asset_class: form.get("asset") as Investment["asset_class"],
            monthly_sip_target: amount(form.get("sip")),
          },
          item,
          item
            ? undefined
            : {
                cost: amount(form.get("cost")),
                value: amount(form.get("value")),
                date: String(form.get("date")),
              },
        );
        finish("Holding saved.");
      }
    } catch (e) {
      setError(
        e instanceof HoldingError
          ? e.message
          : "Could not save. Check your entries and try again.",
      );
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !item ||
      !confirm(
        "Remove this holding, opening investment and all saved market values?",
      )
    )
      return;
    setBusy(true);
    try {
      await removeHolding(db, item);
      finish("Holding removed.");
    } catch (e) {
      setError(
        e instanceof HoldingError ? e.message : "Could not remove holding.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      aria-labelledby="holding-heading"
      ref={(node) => {
        ref.current = node;
        if (node && !node.open) node.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) finish();
      }}
    >
      <form className="grid gap-4" onSubmit={submit}>
        <div className="flex justify-between items-center">
          <h2 id="holding-heading">
            {marks
              ? "Refresh market values"
              : item
                ? "Edit holding"
                : "Add holding"}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close"
            disabled={busy}
            onClick={() => finish()}
          >
            <X />
          </Button>
        </div>
        {editor.kind === "marks" ? (
          <>
            <label>
              Valuation month
              <input
                type="month"
                required
                min="1900-01"
                max={today().slice(0, 7)}
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </label>
            <p>
              Enter the total market value of each holding in rupees. Leave a
              field blank to skip it. Saving replaces that month’s value.
            </p>
            {editor.holdings.map((h) => (
              <label key={h.id + month}>
                {h.name}
                <input
                  {...numberProps}
                  required={false}
                  name={h.id}
                  defaultValue={h.valuations?.[month]}
                  placeholder={"Last value " + money(h.current_value)}
                />
              </label>
            ))}
          </>
        ) : (
          <>
            <label>
              Holding name
              <input
                name="name"
                required
                autoFocus
                maxLength={70}
                defaultValue={item?.name}
                placeholder="e.g. Index fund"
              />
            </label>
            <label>
              Asset class
              <select name="asset" defaultValue={item?.asset_class}>
                {Object.entries(classes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {!item && (
              <>
                <p>
                  Enter only capital you won’t link to bank transactions. Linked
                  purchases automatically add to invested capital.
                </p>
                <label>
                  Opening investment (₹)
                  <input {...numberProps} name="cost" defaultValue="0" />
                </label>
                <label>
                  Opening date
                  <input
                    type="date"
                    name="date"
                    defaultValue={today()}
                    required
                    min="1900-01-01"
                    max={today()}
                  />
                </label>
                <label>
                  Current market value (₹)
                  <input {...numberProps} name="value" />
                </label>
              </>
            )}
            <label>
              Monthly SIP target (₹)
              <input
                {...numberProps}
                name="sip"
                defaultValue={item?.monthly_sip_target ?? 0}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex gap-3">
          {item && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={remove}
            >
              <Trash2 />
              Remove
            </Button>
          )}
          <Button className="ml-auto" disabled={busy}>
            {marks ? "Save values" : "Save holding"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export function Portfolio({
  data,
  trend,
}: {
  data: Data;
  trend: ReturnType<typeof overview>["trend"];
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [message, setMessage] = useState("");
  const { holdings, logs } = data;
  const month = today().slice(0, 7);
  return (
    <>
      <section className="panel card">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <h2>Holdings ({holdings.length})</h2>
          <div className="flex gap-2 flex-wrap">
            <Button
              disabled={!holdings.length}
              variant="outline"
              onClick={() => setEditor({ kind: "marks", holdings })}
            >
              <RefreshCw />
              Refresh market values
            </Button>
            <Button onClick={() => setEditor({ kind: "holding" })}>
              <Plus />
              Add holding
            </Button>
          </div>
        </div>
        <span role="status" className="text-teal-700">
          {message}
        </span>
        {!holdings.length ? (
          <p className="mt-5">
            Add existing investments here or link a debit in{" "}
            <a href="#transactions">Transactions</a> to start tracking
            purchases.
          </p>
        ) : (
          <div className="wide">
            <table className="responsive">
              <thead>
                <tr>
                  {[
                    "Holding",
                    "Invested",
                    "Latest value",
                    "Gain / loss",
                    "This month / SIP",
                    "Valued",
                    "Edit",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => {
                  const gain =
                    paise(h.current_value) - paise(h.invested_amount);
                  const date = latest(h);
                  const bought = logs
                    .filter(
                      (l) =>
                        l.investment_id === h.id &&
                        l.type === "buy" &&
                        l.bank_txn_id &&
                        l.txn_date.startsWith(month),
                    )
                    .reduce((s, l) => s + paise(l.amount), 0);
                  return (
                    <tr key={h.id}>
                      <td data-label="Holding">
                        <strong>{h.name}</strong>
                        <small>{classes[h.asset_class]}</small>
                      </td>
                      <td data-label="Invested">{money(h.invested_amount)}</td>
                      <td data-label="Latest value">
                        {date || h.current_value
                          ? money(h.current_value)
                          : "Pending"}
                      </td>
                      <td
                        data-label="Gain / loss"
                        className={gain < 0 ? "loss" : "positive"}
                      >
                        {date || h.current_value ? (
                          <>
                            {money(gain / 100)}
                            <small>
                              {percent(ratio(gain, paise(h.invested_amount)))}
                            </small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td data-label="This month / SIP">
                        {money(bought / 100)} / {money(h.monthly_sip_target)}
                      </td>
                      <td data-label="Valued">{date ?? "Pending"}</td>
                      <td data-label="Edit">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={"Edit " + h.name}
                          onClick={() =>
                            setEditor({ kind: "holding", item: h })
                          }
                        >
                          <Pencil />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3">
          SIP progress counts linked bank purchases this month. Blueprint
          targets are separate. Update prices manually after purchases.
        </p>
      </section>
      <div className="pair">
        <Allocation holdings={holdings} />
        <Growth trend={trend} />
      </div>
      <section className="panel card">
        <h2>Investment ledger</h2>
        {logs.length ? (
          <div className="wide">
            <table>
              <thead>
                <tr>
                  {["Date", "Holding", "Type", "Source", "Amount"].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...logs]
                  .sort((a, b) => b.txn_date.localeCompare(a.txn_date))
                  .map((l) => (
                    <tr key={l.id}>
                      <td>{l.txn_date}</td>
                      <td>
                        {holdings.find((h) => h.id === l.investment_id)?.name}
                      </td>
                      <td className="capitalize">{l.type}</td>
                      <td>
                        {l.bank_txn_id
                          ? "Bank transaction"
                          : "Opening investment"}
                      </td>
                      <td>{money(l.amount)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Opening investments and linked purchases appear here.</p>
        )}
      </section>
      {editor && (
        <EditorDialog
          editor={editor}
          close={(text) => {
            setMessage(text);
            setEditor(null);
          }}
        />
      )}
    </>
  );
}
