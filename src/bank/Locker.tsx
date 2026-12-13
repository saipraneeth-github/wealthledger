import { useState, useSyncExternalStore, type FormEvent } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "../components/ui/button";
import * as vault from "./vault";

export const useLocker = () =>
  useSyncExternalStore(vault.subscribe, vault.state);
export function Passphrase({
  done,
  cancel,
  manual = false,
}: {
  done: () => void;
  cancel: () => void;
  manual?: boolean;
}) {
  const create = useLocker() === "new";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const pass = String(data.get("master"));
    if (create && pass !== data.get("confirm")) {
      setError("Passphrases do not match.");
      return;
    }
    setBusy(true);
    try {
      await vault.unlock(pass, create);
      done();
    } catch {
      setError(
        create
          ? "Unable to create locker. Check browser storage."
          : "Unable to unlock. Check the master passphrase.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      aria-label="Password locker"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) cancel();
      }}
    >
      <form className="grid gap-4" onSubmit={submit} autoComplete="off">
        <LockKeyhole />
        <h2>{create ? "Create password locker" : "Unlock password locker"}</h2>
        <p>
          {create
            ? "Use a unique passphrase of at least 12 characters. Only this browser stores your encrypted PDF passwords. A forgotten passphrase cannot be recovered."
            : "Unlock to try saved PDF passwords for this account. The locker locks after 10 minutes without use or when you reload."}
        </p>
        <label>
          Master passphrase
          <input
            name="master"
            type="password"
            minLength={12}
            autoComplete="off"
            required
            autoFocus
          />
        </label>
        {create && (
          <label>
            Confirm passphrase
            <input name="confirm" type="password" autoComplete="off" required />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy}>
          {create ? "Create locker" : "Unlock locker"}
        </Button>
        <Button disabled={busy} type="button" variant="ghost" onClick={cancel}>
          {manual ? "Use PDF password instead" : "Cancel"}
        </Button>
      </form>
    </dialog>
  );
}
export function Locker({ account }: { account: string }) {
  const state = useLocker();
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <details className="mt-4">
      <summary>
        Password locker ·{" "}
        {state === "open" ? "Unlocked" : state === "new" ? "Set up" : "Locked"}
      </summary>
      <div className="panel p-4 mt-2 grid gap-3">
        <p>
          Saved passwords are encrypted on this device. The locker tries the
          exact PDF first, then other saved passwords for the selected account.
          It locks after 10 minutes without use or on reload.
        </p>
        <div className="flex flex-wrap gap-2">
          {state === "open" ? (
            <>
              <Button onClick={vault.lock}>Lock now</Button>
              <Button
                variant="outline"
                onClick={async () => {
                  if (
                    confirm(
                      "Forget all saved PDF passwords for the selected account?",
                    )
                  ) {
                    try {
                      await vault.forget(account);
                      setMessage("Account passwords removed.");
                    } catch {
                      setMessage("Could not update the locker.");
                    }
                  }
                }}
              >
                Forget account passwords
              </Button>
            </>
          ) : (
            <Button onClick={() => setShow(true)}>
              {state === "new" ? "Set up locker" : "Unlock locker"}
            </Button>
          )}
          {state !== "new" && (
            <Button
              variant="outline"
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete all saved PDF passwords on this device for every account?",
                  )
                ) {
                  vault.reset();
                  setMessage("Locker removed.");
                }
              }}
            >
              Delete locker
            </Button>
          )}
        </div>
        <span role="status">{message}</span>
        {show && (
          <Passphrase
            done={() => setShow(false)}
            cancel={() => setShow(false)}
          />
        )}
      </div>
    </details>
  );
}
