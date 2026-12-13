import { useState, useRef, useEffect, type ChangeEvent } from "react";
import {
  DatabaseBackup,
  ArrowDownToLine,
  FileSpreadsheet,
  Cloud,
  Upload,
  RefreshCw,
  ExternalLink,
  LockKeyhole,
  CheckCircle2,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { db } from "../db";
import {
  snapshot,
  replace,
  validate,
  backup,
  message,
  DataError,
  type Snapshot,
  type Tab,
} from "./snapshot";
import { loadGoogle, authorize, sheetId } from "./sheets";
import {
  apply,
  create,
  disconnect,
  lastId,
  lastTime,
  prepare,
  type Preview,
} from "./transfer";
import type { Choice } from "./merge";
import { today } from "../insights/model";

const clientKey = "wealthledger.client";
type Session = Awaited<ReturnType<typeof authorize>>;
type Props = {
  month: string;
  setMonth: (m: string) => void;
  exportFile: () => void;
  exporting: boolean;
  setSync: (s: string) => void;
};
function summary(data: Snapshot) {
  return (
    data.accounts.length +
    " accounts · " +
    data.transactions.length +
    " transactions · " +
    data.investments.length +
    " holdings"
  );
}
function differences(p: Preview, id: string) {
  const [table, key] = id.split(":");
  function row(s: Snapshot | null): Record<string, unknown> {
    if (!s) return {};
    if (id === "income") return { income: s.income };
    return { ...s[table as Tab].find((item) => item.id === key) };
  }
  const left = row(p.local),
    right = row(p.remote.snapshot);
  return (
    <details key={id}>
      <summary>
        {String(
          left.name ?? right.name ?? left.category ?? right.category ?? table,
        )}{" "}
        · {table}
      </summary>
      {[...new Set([...Object.keys(left), ...Object.keys(right)])]
        .filter((k) => JSON.stringify(left[k]) !== JSON.stringify(right[k]))
        .map((k) => (
          <div key={k}>
            <strong>{k}</strong>
            <p>Device · {JSON.stringify(left[k]) ?? "Removed"}</p>
            <p>Sheet · {JSON.stringify(right[k]) ?? "Removed"}</p>
          </div>
        ))}
    </details>
  );
}

export default function SyncPage({
  month,
  setMonth,
  exportFile,
  exporting,
  setSync,
}: Props) {
  const [client, setClient] = useState(
    localStorage.getItem(clientKey) ||
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      "",
  );
  const [ready, setReady] = useState(!!window.google?.accounts?.oauth2);
  const [session, setSession] = useState<Session | null>(null);
  const [id, setId] = useState(lastId);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [auto, setAuto] = useState(false);
  const [restore, setRestore] = useState<{
    before: Snapshot;
    after: Snapshot;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const linked = lastId();
  const time = lastTime();
  const token = session?.access_token || "";
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 6500);
    return () => clearTimeout(timer);
  }, [note]);
  async function run(fn: () => Promise<string>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNote("");
    setError("");
    try {
      setNote(await fn());
    } catch (e) {
      setError(message(e));
      setAuto(false);
      setPreview(null);
      setRestore(null);
      setSync("Needs attention");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(
      () => {
        setAuto(false);
        setPreview(null);
        setSession(null);
        setSync("Sign in again");
        setError("");
        setNote("Your Google session expired. Sign in to resume sync.");
      },
      Math.max(1, session.expires_in - 60) * 1000,
    );
    return () => clearTimeout(timer);
  }, [session, setSync]);
  useEffect(() => {
    if (!auto || !session || !linked) return;
    const tick = () => {
      if (document.hidden || !navigator.onLine || linked !== lastId()) return;
      void run(async () => {
        const p = await prepare(session.access_token, linked);
        if (p.conflicts.length || p.deletions) {
          setPreview(p);
          setAuto(false);
          setSync("Review sync");
          return "Automatic sync paused. Review changes below.";
        }
        await apply(session.access_token, p);
        return "Automatic sync complete.";
      });
    };
    const interval = setInterval(tick, 60000);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", tick);
    };
  }, [auto, session, linked, setSync]);
  function compare(choice?: Choice) {
    setAuto(false);
    setSync("Review sync");
    void run(async () => {
      const p = await prepare(token, sheetId(id), choice);
      setPreview(p);
      return p.next
        ? "Review the changes before syncing."
        : "Resolve conflicting changes before syncing.";
    });
  }
  function readBackup(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setAuto(false);
    setPreview(null);
    setSync("Local only");
    void run(async () => {
      if (f.size > 100 * 1024 * 1024)
        throw new DataError("Select a JSON backup up to 100 MB.");
      let parsed: unknown;
      try {
        parsed = JSON.parse(await f.text());
      } catch {
        throw new DataError("This file is not a valid JSON backup.");
      }
      const after = validate(parsed);
      setRestore({ after, before: await snapshot(db) });
      return "Backup validated. Nothing has been changed yet.";
    });
  }
  return (
    <div className="transfer">
      <h1>Data & sync</h1>
      <p>Keep a local copy or connect your own Google Sheet.</p>
      <div className="transfer-layout">
        <section className="panel cloudcard">
          <div className="cardtitle">
            <i>
              <Cloud />
            </i>
            <div>
              <h2>Google Sheets</h2>
              <p>{linked ? "Master sheet connected" : "Optional cloud sync"}</p>
            </div>
          </div>
          {linked && (
            <div className="connection">
              <a
                href={
                  "https://docs.google.com/spreadsheets/d/" +
                  encodeURIComponent(linked) +
                  "/edit"
                }
                target="_blank"
                rel="noreferrer"
              >
                Open & share master sheet <ExternalLink size={15} />
              </a>
              <small>
                Last synced{" "}
                {time ? new Date(time).toLocaleString("en-IN") : "—"}
              </small>
            </div>
          )}
          {!session ? (
            <>
              <p>
                Connect one sheet for all six tables and your monthly income.
                Use Google’s Share menu to manage access.
              </p>
              <label>
                Google OAuth client ID
                <input
                  placeholder="…apps.googleusercontent.com"
                  value={client}
                  onChange={(e) => setClient(e.target.value.trim())}
                />
              </label>
              <details>
                <summary>How to set up Google access</summary>
                <p>
                  In{" "}
                  <a
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Google Cloud
                  </a>
                  , enable the Sheets API and create a Web application OAuth
                  client. Add <strong>{location.origin}</strong> as an
                  authorised JavaScript origin. If testing, add your Google
                  account as a test user. Paste only the public client ID here.
                </p>
              </details>
              <p>
                Google requests permission to edit your spreadsheets to support
                existing sheet IDs. WealthLedger only writes to the master you
                select. Sign-in tokens stay in this tab.
              </p>
              <Button
                disabled={busy || !client}
                onClick={() =>
                  run(async () => {
                    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client))
                      throw new DataError("Check the Google OAuth client ID.");
                    localStorage.setItem(clientKey, client);
                    if (!ready) {
                      await loadGoogle();
                      setReady(true);
                      return "Google is ready. Select Sign in with Google.";
                    }
                    setSession(await authorize(client));
                    return "Signed in. Select a master sheet.";
                  })
                }
              >
                {ready ? "Sign in with Google" : "Enable Google sign-in"}
              </Button>
            </>
          ) : (
            <>
              <div className="flex gap-2 flex-wrap">
                <Button
                  disabled={busy || !!restore}
                  onClick={() => {
                    if (
                      !confirm(
                        "Create a new spreadsheet in your Google Drive and upload this device’s financial records?",
                      )
                    )
                      return;
                    setAuto(false);
                    setPreview(null);
                    void run(async () => {
                      setId(await create(token));
                      setSync("Synced");
                      return "Master sheet created and populated.";
                    });
                  }}
                >
                  <FileSpreadsheet />
                  Create master sheet
                </Button>
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    setSession(null);
                    setPreview(null);
                    setAuto(false);
                    setSync("Local only");
                    setError("");
                    setNote("Signed out of WealthLedger.");
                  }}
                >
                  Sign out
                </Button>
              </div>
              <label>
                Existing sheet ID or URL
                <input
                  value={id}
                  disabled={busy || auto}
                  onChange={(e) => {
                    setId(e.target.value);
                    setPreview(null);
                  }}
                  placeholder="Paste your sheet URL"
                />
              </label>
              <Button
                disabled={busy || !id || !!restore}
                onClick={() => compare()}
              >
                <RefreshCw />
                Compare & sync
              </Button>
              {linked && linked === id && !preview && !restore && (
                <label className="auto">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={auto}
                    onChange={(e) => {
                      setAuto(e.target.checked);
                      setSync(e.target.checked ? "Auto sync" : "Manual sync");
                    }}
                  />{" "}
                  Auto sync every minute while this tab is visible
                </label>
              )}
              {preview && (
                <section className="confirm">
                  <strong>
                    {preview.push} to sheet · {preview.pull} to device ·{" "}
                    {preview.deletions} deletions
                  </strong>
                  <p>Destination · {preview.id}</p>
                  {preview.conflicts.length > 0 && (
                    <div>
                      <p>
                        {preview.conflicts.length} conflicts. Compare edits and
                        choose one side for all conflicts.
                      </p>
                      {preview.conflicts.map((id) => differences(preview, id))}
                    </div>
                  )}
                  {!preview.next ? (
                    <div className="flex gap-2 flex-wrap">
                      <Button disabled={busy} onClick={() => compare("device")}>
                        Keep device edits
                      </Button>
                      <Button disabled={busy} onClick={() => compare("sheet")}>
                        Keep sheet edits
                      </Button>
                    </div>
                  ) : (
                    <>
                      <p>After sync · {summary(preview.next)}</p>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await apply(token, preview);
                            setId(preview.id);
                            setPreview(null);
                            setSync("Synced");
                            return "Sync complete.";
                          })
                        }
                      >
                        Confirm sync
                      </Button>
                    </>
                  )}
                  <Button
                    disabled={busy}
                    variant="ghost"
                    onClick={() => {
                      setPreview(null);
                      setNote("");
                      setSync("Local only");
                    }}
                  >
                    Cancel
                  </Button>
                </section>
              )}
            </>
          )}
          {linked && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                disconnect();
                setSession(null);
                setAuto(false);
                setId("");
                setPreview(null);
                setSync("Local only");
                setError("");
                setNote("Disconnected. Your sheet remains in Google Drive.");
              }}
            >
              Disconnect sheet
            </Button>
          )}
        </section>
        <div className="utilities">
          <section className="panel">
            <div className="cardtitle">
              <i>
                <FileSpreadsheet />
              </i>
              <div>
                <h2>Excel workbook</h2>
                <p>All transactions and three report tabs</p>
              </div>
            </div>
            <label>
              Report month
              <input
                type="month"
                min="1900-01"
                max="9999-12"
                value={month}
                onChange={(e) =>
                  setMonth(
                    (e.target.validity.valid && e.target.value) ||
                      today().slice(0, 7),
                  )
                }
              />
            </label>
            <Button disabled={exporting} onClick={exportFile}>
              <ArrowDownToLine />
              Download Excel
            </Button>
          </section>
          <section className="panel">
            <div className="cardtitle">
              <i>
                <DatabaseBackup />
              </i>
              <div>
                <h2>Local backup</h2>
                <p>A restorable copy of your ledger</p>
              </div>
            </div>
            <p>
              JSON and Excel files contain unencrypted financial information.
              Store them privately.
            </p>
            <div className="flex gap-2 flex-wrap">
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    backup(await snapshot(db));
                    return "JSON backup prepared.";
                  })
                }
              >
                <ArrowDownToLine />
                Back up JSON
              </Button>
              <input
                hidden
                type="file"
                aria-label="Backup file"
                accept=".json,application/json"
                ref={file}
                onChange={readBackup}
              />
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => file.current?.click()}
              >
                <Upload />
                Restore JSON
              </Button>
            </div>
            {restore && (
              <section className="confirm">
                <strong>Replace local ledger?</strong>
                <p>Current · {summary(restore.before)}</p>
                <p>Backup · {summary(restore.after)}</p>
                <p>
                  All six tables and income will be replaced. This disconnects
                  sync. Your locker stays on this device.
                </p>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await replace(db, restore.after, restore.before);
                      disconnect();
                      setSession(null);
                      setId("");
                      setRestore(null);
                      return "Backup restored.";
                    })
                  }
                >
                  Replace local data
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setRestore(null);
                    setNote("");
                  }}
                >
                  Cancel
                </Button>
              </section>
            )}
          </section>
        </div>
      </div>
      <div className="flex items-start gap-2">
        <LockKeyhole size={17} className="shrink-0 text-teal-700" />
        <p>
          Original statements, column presets and the password locker stay out
          of exports, backups and sync.
        </p>
      </div>
      {(busy || note || error) && (
        <div
          className={"transfer-note " + (error ? "bad" : "")}
          role={error ? "alert" : "status"}
        >
          {!error && <CheckCircle2 size={17} />}
          {busy ? "Working…" : error || note}
        </div>
      )}
    </div>
  );
}
