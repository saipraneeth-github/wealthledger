import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
export function BackupDialog({
  saving,
  close,
  submit,
}: {
  saving: boolean;
  close: () => void;
  submit: (pass: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const pass = String(data.get("pass"));
    if (saving && (pass.trim().length < 12 || pass !== data.get("confirm"))) {
      setError(
        "Use at least 12 characters and enter the same passphrase twice.",
      );
      return;
    }
    setBusy(true);
    try {
      await submit(pass);
      close();
    } catch {
      setError(
        saving
          ? "Could not create the backup. Check available storage."
          : "Unable to open this backup. Check the passphrase and file.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="backup-title"
      className="profile-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={send} className="grid gap-4">
        <h2 id="backup-title">
          {saving ? "Encrypt backup" : "Open encrypted backup"}
        </h2>
        {saving && (
          <p>
            Keep this backup passphrase safe. You’ll need it to restore the file
            on any device.
          </p>
        )}
        <label>
          Backup passphrase
          <input
            name="pass"
            autoComplete="off"
            type="password"
            required
            className="secret-field"
          />
        </label>
        {saving && (
          <label>
            Confirm backup passphrase
            <input
              name="confirm"
              type="password"
              required
              autoComplete="off"
              className="secret-field"
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy}>
          {busy
            ? "Working…"
            : saving
              ? "Download encrypted backup"
              : "Preview backup"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          Cancel
        </Button>
      </form>
    </dialog>
  );
}
