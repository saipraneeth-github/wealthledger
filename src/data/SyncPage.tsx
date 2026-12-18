import {
  encryptedBackup,
  isEncrypted,
  readEncrypted,
} from "../security/crypto";
import { BackupDialog } from "../security/BackupDialog";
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
  download,
  message,
  DataError,
  type Snapshot,
  type Tab,
} from "./snapshot";
import { missingSelection, pickSheet } from "./picker";
import { authorizedSheets, type AuthorizedSheets } from "./authorized";
import { currentUser, preferences } from "../workspace";
import {
  authorize,
  sheetId,
  SheetAccessError,
  SheetsSessionExpired,
} from "./sheets";
import {
  apply,
  create,
  disconnect,
  lastId,
  lastTime,
  lastTitle,
  prepare,
  type Preview,
} from "./transfer";
import type { Choice } from "./merge";
import { today } from "../insights/model";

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
  const user = currentUser();
  const [secure, setSecure] = useState<
    { saving: true } | { saving: false; box: unknown } | null
  >(null);
  const [session, setSession] = useState<Session | null>(null);
  const [id, setId] = useState(lastId);
  const [repair, setRepair] = useState(false);
  const [pickerKey, setPickerKey] = useState(
    () =>
      preferences.getItem("wealthledger.sync.pickerKey") ||
      import.meta.env.VITE_GOOGLE_PICKER_KEY ||
      "",
  );
  const [project, setProject] = useState(
    () =>
      preferences.getItem("wealthledger.sync.project") ||
      import.meta.env.VITE_GOOGLE_PROJECT_NUMBER ||
      user?.client.match(/^\d+(?=-)/)?.[0] ||
      "",
  );
  const pickerAbort = useRef<AbortController | null>(null);
  const [available, setAvailable] = useState<AuthorizedSheets | null>(null);
  const availableRef = useRef<HTMLDivElement>(null);
  const [recovered, setRecovered] = useState(false);
  useEffect(() => {
    setAvailable(null);
  }, [session]);
  const [progress, setProgress] = useState("");
  const resultRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [syncResult, setSyncResult] = useState("");
  useEffect(() => () => pickerAbort.current?.abort(), [session]);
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
    if (busy) return;
    const target = error
      ? errorRef.current
      : preview
        ? resultRef.current
        : available
          ? availableRef.current
          : null;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    }
  }, [preview, error, busy, available]);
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
    setSyncResult("");
    setRecovered(false);
    try {
      setNote(await fn());
    } catch (e) {
      if (e instanceof SheetAccessError) setRepair(true);
      if (e instanceof SheetsSessionExpired) setSession(null);
      setError(
        e instanceof DOMException && e.name === "TimeoutError"
          ? "Google took too long to respond. Compare again to verify the current sheet before retrying."
          : message(e),
      );
      setAuto(false);
      setPreview(null);
      setRestore(null);
      setSync("Needs attention");
    } finally {
      running.current = false;
      setProgress("");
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
  function showAuthorized(pageToken?: string) {
    if (!token || lastId()) return;
    void run(async () => {
      setProgress("Checking authorized spreadsheets…");
      const page = await authorizedSheets(token, pageToken);
      setAvailable(page);
      return "Choose a spreadsheet to preview. No changes made.";
    });
  }
  function compare(choice?: Choice, choose = false, selected?: string) {
    setAuto(false);
    void run(async () => {
      let access = token;
      if (!access && user && linked) {
        const renewed = await authorize(user.client);
        setSession(renewed);
        access = renewed.access_token;
      }
      if (linked !== lastId())
        throw new DataError(
          "The sheet link changed in another tab. Reload before continuing.",
        );
      let target = linked || selected || id;
      let retryLinked = false;
      if (selected && !linked) setId(selected);
      if (choose) {
        setProgress("Waiting for your selection in Google Drive…");
        const controller = new AbortController();
        pickerAbort.current = controller;
        const before = await authorizedSheets(access)
          .then((page) => new Set(page.files.map((file) => file.id)))
          .catch(() => null);
        if (controller.signal.aborted) return "Selection canceled.";
        // A previous grant may have completed in a separate Google window.
        const picked =
          linked && before?.has(linked)
            ? linked
            : await pickSheet(
                access,
                project.trim(),
                pickerKey.trim(),
                controller.signal,
                async () => {
                  if (controller.signal.aborted || !before) return false;
                  const page = await authorizedSheets(access);
                  return page.files.some((file) =>
                    linked ? file.id === linked : !before.has(file.id),
                  );
                },
              );
        if (!picked || controller.signal.aborted)
          return linked
            ? "Selection canceled. Use Retry linked sheet for your saved file."
            : "Selection canceled. Choose from Google Drive to see authorized files.";
        preferences.setItem("wealthledger.sync.project", project.trim());
        preferences.setItem("wealthledger.sync.pickerKey", pickerKey.trim());
        if (linked && picked !== missingSelection && picked !== linked)
          throw new DataError(
            "That selection does not match your linked sheet. Your existing link is unchanged.",
          );
        if (linked !== lastId())
          throw new DataError(
            "The sheet link changed in another tab. Reload before continuing.",
          );
        if (picked === missingSelection) {
          setRecovered(true);
          if (!linked) {
            setProgress("Checking Google Drive for authorized sheets…");
            const page = await authorizedSheets(access);
            if (controller.signal.aborted || lastId())
              return "Selection ended. Please retry.";
            setAvailable(page);
            return "Choose the correct spreadsheet below. No changes made.";
          }
          retryLinked = true;
        } else {
          setId(picked);
          target = picked;
        }
      }
      setProgress(
        retryLinked
          ? "Checking the previously linked sheet…"
          : choose
            ? "Sheet selected. Comparing with your device…"
            : "Comparing your sheet and device…",
      );
      const p = await prepare(access, sheetId(target), choice);
      if (choose && pickerAbort.current?.signal.aborted)
        return "Selection ended. Please retry.";
      if (linked !== lastId())
        throw new DataError(
          "The sheet link changed in another tab. Reload before continuing.",
        );
      setRepair(false);
      setSync("Review sync");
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
      if (isEncrypted(parsed)) {
        setSecure({ saving: false, box: parsed });
        return "";
      }
      const after = validate(parsed);
      setRestore({ after, before: await snapshot(db) });
      return "Backup validated. Nothing has been changed yet.";
    });
  }
  const fileControls = (
    <>
      {linked ? (
        <Button
          variant="outline"
          disabled={busy || !!restore}
          onClick={() => compare()}
        >
          Retry linked sheet
        </Button>
      ) : (
        <>
          <Button
            variant="outline"
            disabled={busy || !!restore}
            onClick={() => showAuthorized()}
          >
            Choose from Google Drive
          </Button>
          {available && (
            <div
              className="connection grid gap-3"
              aria-label="Authorized sheets"
              role="region"
              tabIndex={-1}
              ref={availableRef}
            >
              <strong>Authorized spreadsheets</strong>
              {recovered && (
                <p>
                  Google returned without a file ID. If the Google chooser is
                  still open, close it. Check the updated list and choose the
                  sheet you intended.
                </p>
              )}
              <p>
                {available.files.length
                  ? "Select a file to compare without opening Google Picker."
                  : "No editable spreadsheets on this page. Use Grant file access if your spreadsheet is missing."}
              </p>
              {available.files.map((file) => (
                <button
                  type="button"
                  key={file.id}
                  disabled={busy || !!restore}
                  className="rounded-lg border bg-white p-3 text-left"
                  onClick={() => compare(undefined, false, file.id)}
                >
                  <strong>{file.name}</strong>
                  <small>Sheet ID · {file.id}</small>
                </button>
              ))}
              {available.next && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => showAuthorized(available.next)}
                >
                  Next page
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {(linked || available || repair || error) && (
        <details className="grant-access">
          <summary>Grant file access</summary>
          <p>
            {linked
              ? "Select only the linked master. If you already granted access, use Retry linked sheet above."
              : "Use Google Picker only for a missing spreadsheet. If access was just granted, choose from Google Drive again to refresh the list."}
          </p>
          <details className="picker-settings">
            <summary>Picker settings</summary>
            <p>
              Restrict the browser key to Google Picker and Drive. Allow both
              websites in Google Cloud.
            </p>
            <ul className="mt-2 list-disc pl-5">
              <li>
                <code>{location.origin}/*</code>
              </li>
              <li>
                <code>https://docs.google.com/*</code>
              </li>
            </ul>
            <p>
              Never enter an OAuth secret. Settings are saved locally after
              selection.
            </p>
            <label>
              Google Cloud project number
              <input
                inputMode="numeric"
                value={project}
                onChange={(e) => setProject(e.target.value.trim())}
                disabled={busy}
              />
            </label>
            <label>
              Picker API key
              <input
                type="password"
                autoComplete="off"
                placeholder="Restricted browser key"
                value={pickerKey}
                onChange={(e) => setPickerKey(e.target.value.trim())}
                disabled={busy}
              />
            </label>
          </details>
          <Button
            variant="outline"
            disabled={busy || !!restore}
            onClick={() => compare(undefined, true)}
          >
            Open Google Picker
          </Button>
        </details>
      )}
    </>
  );
  const status = !linked
    ? session
      ? "Select a master sheet"
      : "Optional cloud sync"
    : busy
      ? "Syncing…"
      : !session
        ? "Sheet linked · Authorization required"
        : repair
          ? "Sheet access required"
          : preview?.conflicts.length
            ? "Review conflicts"
            : preview
              ? "Review changes"
              : auto
                ? "Auto sync on"
                : "Connected · Ready to sync";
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
              <p aria-live="polite">{progress || status}</p>
            </div>
          </div>
          {progress.startsWith("Waiting") && (
            <Button
              variant="outline"
              onClick={() => pickerAbort.current?.abort()}
            >
              Cancel selection
            </Button>
          )}
          {syncResult && (
            <p role="status" className="connection">
              {syncResult}
            </p>
          )}
          {linked && (
            <div className="connection">
              <strong>{lastTitle() || "Master spreadsheet"}</strong>
              <p>{user?.email}</p>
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
          {!user ? (
            <p>
              Demo workspace · Google Sheets is disabled. Exit the demo and sign
              in to sync personal records.
            </p>
          ) : user.localOnly ? (
            <p>
              Local unlock · Lock this workspace and sign in with Google to use
              Sheets.
            </p>
          ) : linked && !session ? (
            <>
              <p>
                Renew access to files you select or create with WealthLedger.
                Nothing will be written until you confirm.
              </p>
              <Button disabled={busy || !!restore} onClick={() => compare()}>
                <RefreshCw />
                {busy ? "Syncing…" : "Reauthorize & sync"}
              </Button>
            </>
          ) : !session ? (
            <>
              <p>
                Connect a master sheet for {user.email}. Google access covers
                files you create or select with WealthLedger. Only your chosen
                master is synced.
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setSession(await authorize(user.client));
                    return "Sheets connected. Select a master sheet.";
                  })
                }
              >
                Connect Google Sheets
              </Button>
            </>
          ) : (
            <>
              {!linked && (
                <>
                  {!preview && fileControls}
                  {!preview && (
                    <div className="flex gap-2 flex-wrap">
                      <Button
                        variant="outline"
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
                            setRepair(false);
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
                          setNote("Sheets access ended for this tab.");
                        }}
                      >
                        End Sheets session
                      </Button>
                    </div>
                  )}
                  <label>
                    Existing sheet ID or URL
                    <input
                      value={id}
                      disabled={busy || auto}
                      onChange={(e) => {
                        setId(e.target.value);
                        setPreview(null);
                      }}
                      placeholder="Already authorized sheets only"
                    />
                  </label>
                </>
              )}
              {linked && !preview && repair && fileControls}
              {!preview && !(linked && repair) && (
                <Button
                  disabled={busy || (!linked && !id) || !!restore}
                  onClick={() => compare()}
                >
                  <RefreshCw />
                  {busy ? "Syncing…" : "Compare & sync"}
                </Button>
              )}
              {linked && !repair && !preview && !restore && (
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
                <section
                  className="confirm"
                  ref={resultRef}
                  tabIndex={-1}
                  aria-label="Sync preview"
                >
                  {recovered && (
                    <p>
                      Google returned without a file ID. If the Google chooser
                      is still open, close it. This preview uses your previously
                      linked sheet. Check the destination before confirming.
                    </p>
                  )}
                  <h3>
                    {preview.conflicts.length && !preview.next
                      ? "Review conflicts"
                      : preview.push || preview.pull
                        ? "Review changes"
                        : "No changes needed"}
                  </h3>
                  <strong>
                    {preview.push} to sheet · {preview.pull} to device ·{" "}
                    {preview.deletions} deletions
                  </strong>
                  <p>Destination · {preview.remote.title || preview.id}</p>
                  {preview.remote.title && (
                    <small>Sheet ID · {preview.id}</small>
                  )}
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
                            setSyncResult(
                              preview.push || preview.pull
                                ? "Sync complete. Sent " +
                                    preview.push +
                                    " to the sheet and received " +
                                    preview.pull +
                                    " on this device."
                                : "Already up to date. No records were changed.",
                            );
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
          {linked && !user?.localOnly && (
            <details>
              <summary>Sheet settings</summary>
              {session && !repair && !preview && (
                <p>
                  This sheet is already linked. Use Compare &amp; sync to open
                  its preview directly.
                </p>
              )}
              <p>
                Disconnect to choose another sheet. Your local data and Google
                Drive file will remain. Manage Google permissions in your Google
                Account.
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                {session && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => {
                      setSession(null);
                      setPreview(null);
                      setAuto(false);
                      setSync("Local only");
                      setError("");
                      setNote("Sheets access ended for this tab.");
                    }}
                  >
                    End Sheets session
                  </Button>
                )}
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    disconnect();
                    setSyncResult("");
                    setRepair(false);
                    setSession(null);
                    setAuto(false);
                    setId("");
                    setPreview(null);
                    setSync("Local only");
                    setError("");
                    setNote(
                      "Disconnected. Your sheet remains in Google Drive.",
                    );
                  }}
                >
                  Disconnect sheet
                </Button>
              </div>
            </details>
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
              Plain JSON and Excel exports contain unencrypted financial
              information. Store them privately.
            </p>
            {secure && (
              <BackupDialog
                saving={secure.saving}
                close={() => setSecure(null)}
                submit={async (pass) => {
                  if (secure.saving) {
                    const file = await encryptedBackup(
                      pass,
                      await snapshot(db),
                    );
                    const blob = new Blob([JSON.stringify(file)], {
                      type: "application/json",
                    });
                    if (blob.size > 100 * 1024 * 1024) throw Error();
                    download(
                      blob,
                      "WealthLedger-encrypted-" + today() + ".json",
                    );
                  } else {
                    const after = validate(
                      await readEncrypted(pass, secure.box),
                    );
                    setRestore({ after, before: await snapshot(db) });
                  }
                }}
              />
            )}
            <Button disabled={busy} onClick={() => setSecure({ saving: true })}>
              <LockKeyhole />
              Encrypted backup
            </Button>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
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
                      setRepair(false);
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
          ref={errorRef}
          tabIndex={-1}
          role={error ? "alert" : "status"}
        >
          {!error && <CheckCircle2 size={17} />}
          {busy ? progress || "Working…" : error || note}
        </div>
      )}
    </div>
  );
}
