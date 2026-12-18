import { preferences } from "../workspace";
import { useMemo, useState, useEffect, useRef } from "react";
import {
  CloudUpload,
  LockKeyhole,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { db, currency } from "../db";
import {
  COLUMN_KEYS,
  detectMapping,
  rowsToLines,
  verifyBalanceChain,
  scanBalanceHints,
  type ColumnMapping,
} from "./engine";
import { importRows, ReviewError } from "./ledger";
import { readFile, type PasswordRequest } from "./read";
import { Passphrase, useLocker } from "./Locker";
import * as vault from "./vault";

const labels = {
  date: "Date",
  valueDate: "Value date",
  narration: "Description",
  reference: "Reference",
  debit: "Debit",
  credit: "Credit",
  amount: "Amount",
  drCr: "Dr / Cr",
  balance: "Balance",
};
function preview(
  rows: string[][],
  header: number,
  mapping: ColumnMapping,
  signed: boolean,
) {
  const cols = Object.values(mapping);
  if (
    new Set(cols).size !== cols.length ||
    mapping.date === undefined ||
    (mapping.narration ?? mapping.reference) === undefined ||
    (mapping.amount !== undefined) ===
      (mapping.debit !== undefined || mapping.credit !== undefined)
  )
    return null;
  const hints = scanBalanceHints(rows, mapping);
  const result = rowsToLines(rows, header, mapping, {
    dayFirst: true,
    opening: hints.opening,
    signed,
  });
  return {
    ...result,
    closing: hints.closing ?? result.lines.at(-1)?.balance ?? null,
    check: verifyBalanceChain(result.lines, hints),
  };
}

export function Import({
  account,
  done,
  cancel,
}: {
  account: string;
  done: (message: string, ids: string[]) => void;
  cancel: () => void;
}) {
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [header, setHeader] = useState(-1);
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const returnToChooser = useRef(false);
  useEffect(() => {
    if (!busy && returnToChooser.current) {
      returnToChooser.current = false;
      chooser.current?.focus();
    }
  }, [busy]);
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const [notice, setNotice] = useState("");
  const [ok, setOk] = useState(false);
  const locker = useLocker();
  const [unlock, setUnlock] = useState<{
    done: () => void;
    cancel: () => void;
  } | null>(null);
  const [password, setPassword] = useState<{
    retry: boolean;
    submit: (value: string | null, save?: boolean) => void;
  } | null>(null);
  const pending = useRef<Parameters<PasswordRequest>[1] | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      pending.current?.(null);
    };
  }, []);
  const result = useMemo(
    () => preview(rows, header, mapping, signed),
    [rows, header, mapping, signed],
  );
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0);
  async function load(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setOk(false);
    let cancelled = false,
      attempt = 0,
      manual = false,
      hash = "",
      toSave = "";
    try {
      const data = await readFile(file, (_retry, next) => {
        if (!active.current) {
          next(null);
          return;
        }
        pending.current = next;
        toSave = "";
        function prompt() {
          if (!active.current) return;
          setUnlock(null);
          setPassword({
            retry: manual,
            submit: (value, save) => {
              cancelled = value === null;
              manual = true;
              toSave = save && value ? value : "";
              pending.current = null;
              setPassword(null);
              next(value);
            },
          });
        }
        async function auto() {
          setUnlock(null);
          try {
            hash ||= await vault.fingerprint(file!);
            const secret = await vault.candidate(account, hash, attempt++);
            if (!active.current) return;
            if (secret) {
              pending.current = null;
              next(secret);
              return;
            }
          } catch {
            setNotice("Locker unavailable. Use the PDF password.");
          }
          prompt();
        }
        if (manual || vault.state() === "new") prompt();
        else if (vault.state() === "locked")
          setUnlock({ done: auto, cancel: prompt });
        else void auto();
      });
      if (toSave && active.current) {
        try {
          await vault.remember(
            account,
            hash || (await vault.fingerprint(file)),
            toSave,
          );
          setNotice("Password saved in this device’s encrypted locker.");
        } catch {
          setNotice("PDF unlocked, but the password could not be saved.");
        } finally {
          toSave = "";
        }
      } else if (attempt && !manual)
        setNotice("PDF unlocked with a saved password.");
      if (
        !data.length ||
        data.length > 50000 ||
        data.some((r) => r.length > 256)
      )
        throw Error();
      const detected = detectMapping(data);
      setRows(data);
      setMapping(detected.mapping);
      setHeader(detected.headerRow);
      setSigned(false);
      setKey(
        "columns:" + account + ":" + file.name.split(".").pop()?.toLowerCase(),
      );
    } catch {
      if (!cancelled)
        setError(
          "Could not read this file. Use a text-based PDF, CSV or XLSX up to 10 MB. Scanned images are unsupported.",
        );
    } finally {
      returnToChooser.current = cancelled;
      setBusy(false);
    }
  }
  function preset(save: boolean) {
    try {
      if (save)
        preferences.setItem(key, JSON.stringify({ mapping, header, signed }));
      else {
        const p = JSON.parse(preferences.getItem(key) || "null");
        if (
          !p ||
          !p.mapping ||
          !Number.isInteger(p.header) ||
          p.header >= rows.length ||
          p.header < -1 ||
          Object.values(p.mapping).some(
            (n) => typeof n !== "number" || n >= width || n < 0,
          )
        )
          throw Error();
        setMapping(p.mapping);
        setHeader(p.header);
        setSigned(!!p.signed);
        setOk(false);
      }
      setNotice(
        save
          ? "Preset saved on this device."
          : "Preset applied. Check the columns.",
      );
    } catch {
      setNotice("No compatible preset available for this account and format.");
    }
  }
  async function commit() {
    if (!result || busy) return;
    setBusy(true);
    try {
      const summary = await importRows(db, account, result.lines);
      done(
        summary.added +
          " imported · " +
          summary.skipped +
          " duplicates skipped",
        summary.ids,
      );
    } catch (e) {
      setError(
        e instanceof ReviewError
          ? e.message
          : "Import failed. No transactions were added.",
      );
    } finally {
      setBusy(false);
    }
  }
  const ambiguous = result?.lines.some(
    (l) =>
      l.flags.includes("BOTH_SIDES") ||
      (!l.narration && !l.reference) ||
      !(+l.debit || +l.credit),
  );
  const warnings = result?.lines.filter((l) => l.confidence < 0.9).length;
  const check = result?.check;
  const partial = check && result && check.checked < result.lines.length;
  return (
    <section className="statement-preview panel p-4 sm:p-6 my-5 grid grid-cols-1 gap-4 min-w-0">
      <div className="flex flex-wrap gap-2 justify-between items-center">
        <h2>{rows.length ? "Column mapper & preview" : "Import statement"}</h2>
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
      </div>
      {!rows.length ? (
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            load(e.dataTransfer.files[0]);
          }}
        >
          <CloudUpload size={32} />
          <strong>
            {busy ? "Reading statement…" : "Drop a statement or choose a file"}
          </strong>
          <span>PDF, CSV or XLSX (first sheet) · 10 MB maximum</span>
          <small>
            Files stay on this device. Save passwords only if you choose to.
          </small>
          <input
            type="file"
            ref={chooser}
            autoFocus
            className="sr-only"
            disabled={busy}
            accept=".pdf,.csv,.xlsx"
            onChange={(e) => {
              load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <>
          {result && check && (
            <div className="figures">
              <strong>
                {result.lines.length}{" "}
                {result.lines.length === 1 ? "transaction" : "transactions"}
              </strong>
              <span>
                <ArrowUpRight size={18} /> Debit{" "}
                <b>{currency.format(+check.totalDebit)}</b>
              </span>
              <span>
                <ArrowDownLeft size={18} /> Credit{" "}
                <b>{currency.format(+check.totalCredit)}</b>
              </span>
              {result.closing !== null && (
                <span>
                  Closing balance <b>{currency.format(+result.closing)}</b>
                </span>
              )}
            </div>
          )}
          <div className="flex gap-3 flex-wrap items-end">
            <label>
              First data row
              <input
                type="number"
                min="1"
                max={rows.length}
                value={header + 2}
                onChange={(e) => {
                  setHeader(
                    Math.min(rows.length, Math.max(1, Number(e.target.value))) -
                      2,
                  );
                  setOk(false);
                }}
              />
            </label>
            <Button variant="outline" onClick={() => preset(false)}>
              Load preset
            </Button>
            <Button
              variant="outline"
              disabled={!result}
              onClick={() => preset(true)}
            >
              Save preset
            </Button>
            <span role="status">{notice}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {COLUMN_KEYS.map((k) => (
              <label key={k}>
                {labels[k]}
                <select
                  value={mapping[k] ?? ""}
                  onChange={(e) => {
                    const next = { ...mapping };
                    if (e.target.value === "") delete next[k];
                    else next[k] = Number(e.target.value);
                    setMapping(next);
                    setOk(false);
                  }}
                >
                  <option value="">Unused</option>
                  {Array.from({ length: width }, (_, i) => (
                    <option key={i} value={i}>
                      {i + 1} ·{" "}
                      {(rows[header]?.[i] || rows[header + 1]?.[i] || "").slice(
                        0,
                        40,
                      )}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {mapping.amount !== undefined && (
            <label>
              <input
                type="checkbox"
                checked={signed}
                onChange={(e) => {
                  setOk(false);
                  setSigned(e.target.checked);
                }}
              />{" "}
              Signed amounts (positive credits, negative debits)
            </label>
          )}
          <details>
            <summary>Inspect extracted rows</summary>
            <div className="scroll">
              <table>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <th>{i + 1}</th>
                      {r.map((s, j) => (
                        <td key={j}>{s}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {!result || !check ? (
            <p role="alert">
              Map a date, description or reference, and either separate debit /
              credit columns or one amount column. Use each column once.
            </p>
          ) : (
            <>
              <p
                className={
                  check.status === "FAIL"
                    ? "text-red-700"
                    : partial || check.status === "UNVERIFIABLE"
                      ? "text-amber-800"
                      : "text-teal-700"
                }
              >
                {check.status === "FAIL"
                  ? check.message
                  : partial && check.checked
                    ? "Partial balance check · " +
                      check.checked +
                      " balances available. Verify the statement totals."
                    : check.message}
              </p>
              {result.skipped.length > 0 && (
                <details>
                  <summary>
                    {result.skipped.length} rows skipped · inspect before
                    importing
                  </summary>
                  {result.skipped.map((s) => (
                    <p key={s.row}>
                      Row {s.row + 1} · {s.reason.replaceAll("_", " ")}
                    </p>
                  ))}
                </details>
              )}
              {!!warnings && (
                <p role="alert">
                  {warnings} directions inferred from narration. Check
                  highlighted rows and adjust the mapping if needed.
                </p>
              )}
              <div className="scroll mapped-rows">
                <table>
                  <thead>
                    <tr>
                      {[
                        "#",
                        "Date",
                        "Description",
                        "Debit",
                        "Credit",
                        "Balance",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.lines.map((l) => (
                      <tr
                        key={l.lineNo}
                        className={l.confidence < 0.9 ? "bg-amber-50" : ""}
                      >
                        <td data-label="Row">{l.lineNo}</td>
                        <td data-label="Date">{l.txnDate}</td>
                        <td data-label="Description">
                          {l.narration || l.reference}
                        </td>
                        <td data-label="Debit">{l.debit}</td>
                        <td data-label="Credit">{l.credit}</td>
                        <td data-label="Balance">{l.balance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ambiguous && (
                <p role="alert">
                  Missing descriptions, zero amounts or simultaneous debits and
                  credits. Correct the mapping first.
                </p>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={ok}
                  onChange={(e) => setOk(e.target.checked)}
                />{" "}
                I checked the directions, totals and any skipped rows.
              </label>
              <Button
                className="justify-self-end"
                disabled={busy || !ok || !result.lines.length || ambiguous}
                onClick={commit}
              >
                {busy ? "Importing…" : "Import transactions"}
              </Button>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {unlock && <Passphrase {...unlock} manual />}
      {password && (
        <dialog
          aria-label="Unlock statement"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => password.submit(null)}
        >
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              password.submit(String(form.get("pass")), form.has("save"));
            }}
          >
            <LockKeyhole />
            <h2>Unlock statement</h2>
            {password.retry && (
              <p role="alert">Incorrect password. Try again.</p>
            )}
            <label>
              PDF password
              <input
                name="pass"
                type="password"
                required
                autoFocus
                autoComplete="off"
              />
            </label>
            {locker === "open" ? (
              <label>
                <input type="checkbox" name="save" /> Save in encrypted locker
                for this account
              </label>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setUnlock({
                    done: () => setUnlock(null),
                    cancel: () => setUnlock(null),
                  })
                }
              >
                {locker === "new"
                  ? "Set up locker to save passwords"
                  : "Unlock locker to save passwords"}
              </Button>
            )}
            <Button>Unlock</Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => password.submit(null)}
            >
              Cancel
            </Button>
          </form>
        </dialog>
      )}
    </section>
  );
}
