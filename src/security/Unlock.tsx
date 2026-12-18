import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
import { workspaceName, type Identity } from "../workspace";
import { deriveKey, salt, type Cipher } from "./crypto";
const suffix = ".device-key.v1";
export function localProfiles() {
  return Object.keys(localStorage)
    .filter((k) => /^WealthLedger\.v2\.[0-9a-f]{64}\.device-key\.v1$/.test(k))
    .map((k) => k.slice(0, -suffix.length))
    .sort();
}
const resumeKey = "wealthledger.resume";
export type Gate = { name: string; user?: Identity; resume?: boolean };
export function clearResume() {
  sessionStorage.removeItem(resumeKey);
}
// Navigation hint only. Unlock still authenticates the encrypted profile.
export function rememberTab(name: string, user: Identity) {
  sessionStorage.setItem(
    resumeKey,
    JSON.stringify({
      name,
      localOnly: !!user.localOnly,
      logout: localStorage.getItem(name + ".logout"),
    }),
  );
}
export function resumeGate(): Gate | undefined {
  const raw = sessionStorage.getItem(resumeKey);
  if (!raw) return;
  try {
    const { name, localOnly, logout } = JSON.parse(raw);
    if (
      localProfiles().includes(name) &&
      logout === localStorage.getItem(name + ".logout")
    )
      return { name, resume: localOnly === false };
  } catch {
    /* Ignore invalid navigation hints. */
  }
  clearResume();
}
export function Unlock({
  gate,
  enter,
}: {
  gate: Gate;
  enter: (user: Identity, key: Cipher) => Promise<void>;
}) {
  const { name, user } = gate;
  const storage = name + suffix;
  const [saved] = useState(() => localStorage.getItem(storage));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const pass = String(fields.get("pass"));
    if (!saved && (pass.trim().length < 12 || pass !== fields.get("repeat"))) {
      setError(
        "Use at least 12 characters and enter the same passphrase twice.",
      );
      return;
    }
    setBusy(true);
    setError("");
    let key: Cipher | undefined;
    try {
      const record = saved ? JSON.parse(saved) : { salt: salt() };
      key = await deriveKey(pass, record.salt);
      let identity = user;
      if (saved) {
        const unlocked = key.open(storage, record.box) as Identity;
        if (
          !unlocked.sub ||
          !unlocked.email ||
          (await workspaceName(unlocked)) !== name
        )
          throw Error();
        identity = user ?? { ...unlocked, localOnly: !gate.resume };
      } else {
        if (!identity || identity.localOnly) throw Error();
        const box = key.seal(storage, identity);
        await navigator.locks.request(storage, async () => {
          if (localStorage.getItem(storage) !== null) throw Error();
          const existing = (await indexedDB.databases()).find(
            (d) => d.name === name,
          );
          if (existing?.version && existing.version >= 20) throw Error();
          localStorage.setItem(
            storage,
            JSON.stringify({ salt: record.salt, box }),
          );
        });
      }
      if (!identity) throw Error();
      form.reset();
      await enter(identity, key);
    } catch {
      key?.destroy();
      setError(
        saved
          ? "Could not unlock. Check your passphrase and workspace."
          : "Setup failed. Close other tabs, check storage and reload. Existing encrypted data cannot be reset here.",
      );
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <form className="login-form panel" onSubmit={submit}>
        <h1>{saved ? "Unlock workspace" : "Protect your workspace"}</h1>
        <p>
          {user && user.email + " · "}Device profile {name.slice(-8)}
        </p>
        {!saved ? (
          <p>
            This encrypts this browser’s personal ledger. Close other
            WealthLedger tabs first. Keep your passphrase safe. Google sign-in
            cannot recover it. Your Sheets and existing exports stay unchanged.
          </p>
        ) : (
          <p>
            {gate.resume
              ? "Enter your device passphrase to return to your workspace. Sheets may need authorization when you sync."
              : user
                ? "Enter your device passphrase to continue."
                : "Local access only. Sign in with Google when you need Sheets."}
          </p>
        )}
        <label>
          Device passphrase
          <input
            className="secret-field"
            type="password"
            name="pass"
            required
            minLength={12}
            autoComplete={saved ? "current-password" : "new-password"}
            aria-describedby="device-help"
          />
        </label>
        {!saved && (
          <label>
            Confirm device passphrase
            <input
              className="secret-field"
              type="password"
              name="repeat"
              required
              minLength={12}
              autoComplete="new-password"
            />
          </label>
        )}
        <small id="device-help">
          At least 12 characters. This workspace locks after 5 minutes of
          inactivity.
        </small>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy}>
          {busy
            ? "Opening…"
            : saved
              ? "Unlock workspace"
              : "Encrypt this workspace"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            clearResume();
            location.reload();
          }}
        >
          Back to sign-in
        </Button>
      </form>
    </main>
  );
}
export function idleLock(lock: () => void) {
  const limit = 300000;
  let expires = Date.now() + limit;
  let timer = window.setTimeout(check, limit);
  function check() {
    if (Date.now() >= expires) {
      lock();
      return;
    }
    clearTimeout(timer);
    timer = window.setTimeout(check, expires - Date.now());
  }
  function activity(e: Event) {
    if (!e.isTrusted) return;
    if (Date.now() >= expires) {
      e.stopImmediatePropagation();
      lock();
      return;
    }
    expires = Date.now() + limit;
  }
  for (const event of [
    "pointerdown",
    "keydown",
    "wheel",
    "touchstart",
    "input",
  ])
    window.addEventListener(event, activity, true);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
}
