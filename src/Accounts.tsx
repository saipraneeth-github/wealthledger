import { useRef, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Landmark,
  Wallet,
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  X,
  ShieldCheck,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { db, currency, type Account } from "./db";
import {
  accountKinds,
  AccountError,
  balances,
  saveAccount,
  removeAccount,
} from "./finance";

const icons = { bank: Landmark, credit_card: CreditCard, wallet: Wallet };
function AccountForm({
  account,
  close,
}: {
  account?: Account;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  function dismiss() {
    modal.current?.close();
    close();
  }
  const [kind, setKind] = useState<Account["type"]>(account?.type ?? "bank");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const card = kind === "credit_card";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    try {
      if (removing && account) await removeAccount(db, account);
      else
        await saveAccount(
          db,
          {
            type: kind,
            name: String(data.get("name")),
            opening_balance: Number(data.get("balance")) * (card ? -1 : 1),
          },
          account,
        );
      dismiss();
    } catch (err) {
      setError(
        err instanceof AccountError
          ? err.message
          : "Could not update local storage. Try again.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      aria-labelledby="account-title"
      ref={(el) => {
        modal.current = el;
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) dismiss();
      }}
    >
      <form className="grid gap-5" onSubmit={submit}>
        <h2 id="account-title" className="flex justify-between items-center">
          {removing
            ? "Remove account?"
            : account
              ? "Edit account"
              : "Add account"}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close"
            disabled={busy}
            onClick={dismiss}
          >
            <X />
          </Button>
        </h2>
        {removing && (
          <p className="break-words">
            Remove {account?.name} and its opening balance from this device?
            This cannot be undone.
          </p>
        )}
        <fieldset
          hidden={removing}
          disabled={removing}
          className={removing ? "hidden" : "grid gap-5 min-w-0"}
        >
          <label>
            Account name
            <input
              autoFocus
              name="name"
              required
              maxLength={60}
              placeholder="e.g. Salary account"
              defaultValue={account?.name}
            />
          </label>
          <label>
            Account type
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as Account["type"])}
            >
              {Object.entries(accountKinds).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {card ? "Outstanding amount (₹)" : "Opening balance (₹)"}
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              name="balance"
              aria-describedby="balance-help"
              placeholder="0"
              defaultValue={
                account ? account.opening_balance * (card ? -1 : 1) : ""
              }
            />
          </label>
          <p id="balance-help" className="-mt-3 text-xs">
            {card
              ? "Enter the amount owed as a positive number. Use a negative number for a credit balance."
              : "Use the balance before your first statement. Leave blank for zero."}
          </p>
        </fieldset>
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-between gap-2">
          {account && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError("");
                setRemoving(!removing);
              }}
            >
              {removing ? (
                "Cancel"
              ) : (
                <>
                  <Trash2 />
                  Remove
                </>
              )}
            </Button>
          )}
          <Button
            type="submit"
            className={removing ? "bg-red-700 hover:bg-red-800" : "ml-auto"}
            disabled={busy}
          >
            {removing ? "Confirm removal" : "Save account"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export function Accounts() {
  const accounts = useLiveQuery(() =>
    db.accounts
      .toArray()
      .then((rows) =>
        rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      ),
  );
  const [edit, setEdit] = useState<Account | "new" | null>(null);
  if (!accounts) return <p>Loading accounts…</p>;
  const { net, cash, owed } = balances(accounts);
  return (
    <>
      <h1>Accounts</h1>
      <p>Manage your bank accounts, credit cards and wallets.</p>
      <section className="banner">
        <div className="flex items-center gap-2">
          <Landmark size={18} /> Net opening balance
        </div>
        <strong className="block mt-2 text-3xl">{currency.format(net)}</strong>
      </section>
      <div className="grid gap-6 items-start lg:grid-cols-[1.9fr_1fr]">
        <section className="panel p-4 sm:p-6">
          <div className="flex flex-wrap gap-2 items-center justify-between mb-4">
            <h2>Accounts ({accounts.length})</h2>
            <Button onClick={() => setEdit("new")}>
              <Plus />
              Add account
            </Button>
          </div>
          {!accounts.length && (
            <div className="text-center py-10">
              <Wallet size={36} className="mx-auto mb-4 text-teal-700" />
              <h2>Add your first account</h2>
              <p className="mt-2">
                Start with the account where you receive your income.
              </p>
            </div>
          )}
          {accounts.map((a) => {
            const Icon = icons[a.type];
            return (
              <div className="entry py-3" key={a.id}>
                <i>
                  <Icon size={18} />
                </i>
                <div className="flex-1 min-w-0 break-words">
                  <strong>{a.name}</strong>
                  <p className="text-xs">{accountKinds[a.type]}</p>
                </div>
                <strong className={a.opening_balance < 0 ? "text-red-700" : ""}>
                  {currency.format(a.opening_balance)}
                </strong>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={"Edit " + a.name}
                  onClick={() => setEdit(a)}
                >
                  <Pencil />
                </Button>
              </div>
            );
          })}
        </section>
        <aside className="panel p-6">
          <h2>Opening balances</h2>
          <div className="flex justify-between my-4">
            <span>Positive balances</span>
            <strong>{currency.format(cash)}</strong>
          </div>
          <div className="flex justify-between">
            <span>Amount owed</span>
            <strong>{currency.format(owed)}</strong>
          </div>
          <p className="mt-5 border-t border-slate-200 pt-4 text-sm">
            Balances are separate from your monthly income. Outstanding card
            debt reduces your net balance.
          </p>
          <p className="mt-4 flex gap-2 text-xs">
            <ShieldCheck className="shrink-0 text-teal-700" size={18} />
            Use nicknames. Keep account numbers, PINs and passwords out of this
            app.
          </p>
        </aside>
      </div>
      {edit && (
        <AccountForm
          account={edit === "new" ? undefined : edit}
          close={() => setEdit(null)}
        />
      )}
    </>
  );
}
