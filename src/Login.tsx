import {
  Unlock,
  localProfiles,
  clearResume,
  resumeGate,
  type Gate,
} from "./security/Unlock";
import type { Cipher } from "./security/crypto";
import { useRef, useState } from "react";
import { ArrowRight, Cloud, LockKeyhole, Wallet, LogOut } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  scopedKey,
  workspaceName,
  clientKey,
  currentUser,
  demoKey,
  preferences,
  type Identity,
} from "./workspace";
import { loadGoogle } from "./data/sheets";
import { verifyGoogleLogin } from "./identity";
import "./login.css";

type Start = (user: Identity | null, key?: Cipher) => Promise<void>;
export function Login({ start }: { start: Start }) {
  const [gate, setGate] = useState<Gate | undefined>(resumeGate);
  const profiles = localProfiles();
  const [client, setClient] = useState(
    () =>
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      localStorage.getItem(clientKey) ||
      "",
  );
  const [stage, setStage] = useState<"idle" | "loading" | "ready" | "checking">(
    "idle",
  );
  const [error, setError] = useState("");
  const target = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const busy = stage === "loading" || stage === "checking";
  async function connect() {
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client)) {
      setError(
        "Enter a Google web client ID ending in .apps.googleusercontent.com.",
      );
      return;
    }
    setError("");
    setStage("loading");
    try {
      await loadGoogle();
      const nonce = crypto.randomUUID();
      const google = window.google!.accounts.id;
      google.initialize({
        client_id: client,
        nonce,
        auto_select: false,
        callback: async ({ credential }) => {
          if (pending.current) return;
          pending.current = true;
          setStage("checking");
          try {
            const identity = await verifyGoogleLogin(credential, client, nonce);
            localStorage.setItem(clientKey, client);
            setGate({ name: await workspaceName(identity), user: identity });
          } catch {
            setError(
              "Unable to verify this sign-in. Check your connection and try again.",
            );
            setStage("idle");
            target.current?.replaceChildren();
            pending.current = false;
          }
        },
      });
      target.current!.replaceChildren();
      google.renderButton(target.current!, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: Math.min(340, target.current!.clientWidth),
      });
      setStage("ready");
    } catch {
      setError(
        "Google sign-in is unavailable. Check your connection or use the demo.",
      );
      setStage("idle");
    }
  }
  if (gate) return <Unlock gate={gate} enter={start} />;
  return (
    <main className="login">
      <div className="login-card">
        <div className="login-art">
          <div className="login-brand">
            <img src="./mark.svg" alt="" width="36" /> WealthLedger
          </div>
          <h1>
            Your money,
            <br />
            month by month.
          </h1>
          <p>
            Compare your plan with bank activity and follow your investments
            over time.
          </p>
        </div>
        <div className="login-form">
          <h2>Open your workspace</h2>
          <p>
            Sign in with your Google account. You choose whether to connect a
            spreadsheet later.
          </p>
          <details
            open={
              !import.meta.env.VITE_GOOGLE_CLIENT_ID &&
              !localStorage.getItem(clientKey)
            }
            className="client-settings"
          >
            <summary>Google sign-in settings</summary>
            <label>
              Google OAuth client ID
              <input
                value={client}
                readOnly={stage !== "idle"}
                placeholder="…apps.googleusercontent.com"
                onChange={(e) => setClient(e.target.value.trim())}
              />
            </label>
            <small>
              Use a web client registered for <b>{location.origin}</b>. Never
              paste a client secret.
            </small>
            {stage === "ready" && (
              <button onClick={() => location.reload()}>Reset sign-in</button>
            )}
          </details>
          {error && <p role="alert">{error}</p>}
          {stage === "idle" && (
            <Button onClick={connect}>
              Enable Google sign-in <ArrowRight size={16} />
            </Button>
          )}
          {busy && (
            <p role="status">
              {stage === "loading"
                ? "Loading Google sign-in…"
                : "Verifying account…"}
            </p>
          )}
          <div ref={target} className="google-slot" />
          {profiles.map((name) => (
            <Button
              key={name}
              variant="outline"
              disabled={busy}
              onClick={() => setGate({ name })}
            >
              <LockKeyhole size={15} />
              Unlock offline · {name.slice(-8)}
            </Button>
          ))}
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void start(null)}
          >
            Open demo workspace
          </Button>
          <small>
            <LockKeyhole size={16} /> Demo data is shared in this browser. Use
            sample records only. Personal workspaces use a device passphrase.
          </small>
        </div>
      </div>
    </main>
  );
}

export function Welcome({ done }: { done: () => void }) {
  return (
    <main className="login">
      <section className="login-form panel">
        <div className="login-brand">
          <img src="./mark.svg" alt="" width="32" /> WealthLedger
        </div>
        <h1>Welcome</h1>
        <p>{currentUser()?.email}</p>
        <p>
          This is a new workspace on this device. Start a plan, or bring in an
          existing ledger from Google Sheets or a JSON backup.
        </p>
        <Button
          onClick={() => {
            location.hash = "blueprint";
            done();
          }}
        >
          <Wallet size={18} /> Set up my blueprint
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            location.hash = "data";
            done();
          }}
        >
          <Cloud size={18} /> Connect or restore data
        </Button>
        <button onClick={signOut}>Sign out</button>
      </section>
    </main>
  );
}
function exit() {
  document.body.hidden = true;
  clearResume();
  sessionStorage.removeItem(demoKey);
  history.replaceState(null, "", location.pathname);
  location.reload();
}
export function watchLogout() {
  const user = currentUser();
  if (!user) return;
  const signal = preferences.getItem("logout");
  window.addEventListener("storage", (e) => {
    if (e.key === null || preferences.getItem("logout") !== signal) exit();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) exit();
  });
  window.addEventListener("pagehide", () => {
    document.body.hidden = true;
  });
}
export function signOut() {
  try {
    if (currentUser()) {
      preferences.setItem("logout", crypto.randomUUID());
      window.google?.accounts.id.disableAutoSelect();
    }
  } finally {
    exit();
  }
}
export function AccountMenu() {
  const user = currentUser();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="profile-button"
        aria-label="Workspace account"
        onClick={() => dialog.current?.showModal()}
      >
        {user ? user.email[0].toUpperCase() : "Demo"}
      </button>
      <dialog
        className="profile-dialog workspace-dialog"
        ref={dialog}
        aria-label="Workspace account"
      >
        <h2>{user ? "Personal workspace" : "Demo workspace"}</h2>
        <p>
          {user?.email ??
            "This browser’s demo is shared. Use sample data only."}
        </p>
        <p>
          {user
            ? "Locking or signing out closes this workspace in all tabs. Your records stay on this device."
            : "Google Sheets is disabled here."}
        </p>
        {user && (
          <p>
            Device profile <strong>{scopedKey("").slice(-9, -1)}</strong>
            <br />
            Locks after 5 minutes of inactivity
          </p>
        )}
        <div className="workspace-actions">
          {user && (
            <Button onClick={signOut}>
              <LockKeyhole size={16} />
              Lock now
            </Button>
          )}
          <Button variant={user ? "outline" : "default"} onClick={signOut}>
            <LogOut size={16} />
            {user ? "Sign out and switch account" : "Exit demo"}
          </Button>
          <Button variant="ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
        </div>
      </dialog>
    </>
  );
}
