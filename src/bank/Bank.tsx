import { useState, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Check,
  Upload,
  Trash2,
  Search,
  ChevronDown,
  Pencil,
  CheckCircle2,
} from "lucide-react";
import { paise } from "../finance";
import { db, currency, type Transaction, type Investment } from "../db";
import { Button } from "../components/ui/button";
import { Import } from "./Import";
import { Locker } from "./Locker";
import {
  buckets,
  classes,
  ReviewError,
  review,
  ruleLookup,
  tag,
} from "./ledger";
import type { Rule } from "../db";
import "./bank.css";

function Row({
  row,
  rule,
  holdings,
  notify,
}: {
  row: Transaction;
  rule?: Rule;
  holdings: Investment[];
  notify: (message: string) => void;
}) {
  const [category, setCategory] = useState(row.category);
  const [bucket, setBucket] = useState(row.bucket);
  const [merchant, setMerchant] = useState(row.clean_merchant);
  const [notes, setNotes] = useState(row.notes);
  const [remember, setRemember] = useState(false);
  const [keyword, setKeyword] = useState(row.clean_merchant.slice(0, 160));
  const [link, setLink] = useState(row.linked_investment_id || "");
  const [name, setName] = useState("");
  const [asset, setAsset] = useState<Investment["asset_class"]>("equity_mf");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const investment = bucket === "investment" && row.type === "debit";
  const defaults = rule && tag(row, rule);
  const matches =
    defaults &&
    merchant.trim() === defaults.clean_merchant &&
    category.trim() === defaults.category &&
    bucket === defaults.bucket &&
    (investment ? link : "") === (defaults.linked_investment_id ?? "");
  const [updateId, setUpdateId] = useState("");
  const saveRule = rule ? !matches && updateId === rule.id : remember;
  async function save(verified: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const count = await review(
        db,
        row,
        {
          clean_merchant: merchant,
          category,
          bucket,
          notes,
          linked_investment_id:
            investment && link && link !== "new" ? link : null,
          is_verified: verified,
        },
        saveRule ? (rule?.match_keyword ?? keyword) : undefined,
        investment && link === "new" ? { name, asset_class: asset } : undefined,
      );
      notify(
        saveRule
          ? "Rule saved · " + count + " other transactions tagged"
          : verified
            ? "Transaction verified"
            : "Returned to review",
      );
      setRemember(false);
      setUpdateId("");
      setError("");
    } catch (e) {
      setError(
        e instanceof ReviewError
          ? e.message
          : "Could not save changes. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="txn">
      <div>
        <div className="flex justify-between gap-2 items-center">
          <time>{row.txn_date.split("-").reverse().join("/")}</time>
          <strong className={row.type === "credit" ? "text-teal-700" : ""}>
            {row.type === "debit" ? "−" : "+"}
            {currency.format(row.amount)}
          </strong>
        </div>
        <p className="raw">{row.raw_description}</p>
        <small className={row.is_verified ? "text-teal-700" : "text-amber-800"}>
          {row.is_verified ? "Verified" : "Unverified"}
        </small>
      </div>
      <div className="grid gap-2">
        <label>
          Merchant
          <input
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
          />
        </label>
        <label>
          Notes
          <input
            value={notes}
            placeholder="Optional"
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </div>
      <div className="grid gap-2">
        <label>
          Bucket
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value as Transaction["bucket"])}
          >
            {Object.entries(buckets).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <input
            list="categories"
            placeholder="Select or type"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </label>
        {investment && (
          <label>
            Link holding
            <select value={link} onChange={(e) => setLink(e.target.value)}>
              <option value="">No holding</option>
              {holdings.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
              <option value="new">+ New holding</option>
            </select>
          </label>
        )}
        {investment && link === "new" && (
          <>
            <label>
              Holding name
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Asset class
              <select
                value={asset}
                onChange={(e) =>
                  setAsset(e.target.value as Investment["asset_class"])
                }
              >
                {Object.entries(classes).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      <div className="grid gap-2 content-start">
        {rule ? (
          <>
            <label className="font-semibold">
              <input type="checkbox" checked disabled readOnly /> Remember rule
            </label>
            <small className="text-teal-700 break-words">
              {matches
                ? "Matches saved rule"
                : "Saved rule for this description"}{" "}
              · {rule.match_keyword}
            </small>
            {!matches && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={saveRule}
                    onChange={(e) =>
                      setUpdateId(e.target.checked ? rule.id : "")
                    }
                  />{" "}
                  Update saved rule
                </label>
                <small>
                  {saveRule
                    ? "Also changes matching unverified and future transactions across accounts."
                    : "Changes apply only to this transaction."}
                </small>
              </>
            )}
          </>
        ) : (
          <>
            <label>
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />{" "}
              Remember rule
            </label>
            {remember && (
              <label>
                Keyword or /regex/
                <input
                  maxLength={160}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                />
                <small>
                  Applies across accounts to matching unverified and future
                  transactions.
                </small>
              </label>
            )}
          </>
        )}
        <Button disabled={busy} onClick={() => save(true)}>
          <Check />
          {row.is_verified ? "Save changes" : "Verify"}
        </Button>
        {row.is_verified && (
          <Button disabled={busy} variant="outline" onClick={() => save(false)}>
            Unverify
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </article>
  );
}

export default function Bank() {
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const budgets = useLiveQuery(() => db.planned_budgets.toArray(), [], []);
  const holdings = useLiveQuery(() => db.investments.toArray(), [], []);
  const rules = useLiveQuery(() => db.categorization_rules.toArray(), [], []);
  const lookup = useMemo(() => ruleLookup(rules), [rules]);
  const [chosen, setChosen] = useState("");
  const account = accounts.some((a) => a.id === chosen)
    ? chosen
    : accounts[0]?.id || "";
  const [upload, setUpload] = useState(false);
  const [month, setMonth] = useState("");
  const [history, setHistory] = useState(false);
  const [editing, setEditing] = useState("");
  const [latest, setLatest] = useState<Set<string> | null>(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const [query, setQuery] = useState("");
  const [bucket, setBucket] = useState("");
  const [limit, setLimit] = useState(30);
  const [message, setMessage] = useState("");
  const rows = useLiveQuery(
    () => db.transactions.where("account_id").equals(account).toArray(),
    [account],
    [],
  );
  const filtered = useMemo(
    () =>
      rows
        .filter(
          (t) =>
            t.txn_date.startsWith(month) &&
            (!bucket || t.bucket === bucket) &&
            [
              t.raw_description,
              t.category,
              t.notes,
              t.clean_merchant,
              String(t.amount),
            ].some((x) => x.toLowerCase().includes(query.trim().toLowerCase())),
        )
        .sort(
          (a, b) =>
            Number(a.is_verified) - Number(b.is_verified) ||
            b.txn_date.localeCompare(a.txn_date),
        ),
    [rows, query, month, bucket],
  );
  const pending = filtered.filter((t) => !t.is_verified);
  const queue =
    onlyNew && latest ? pending.filter((t) => latest.has(t.id)) : pending;
  const groups = useMemo(() => {
    const map = new Map<
      string,
      { name: string; entries: Transaction[]; net: number }
    >();
    for (const t of filtered) {
      if (!t.is_verified) continue;
      const name = t.category.trim() || "Uncategorized";
      const key = name.toLowerCase();
      const group = map.get(key) ?? { name, entries: [], net: 0 };
      group.entries.push(t);
      group.net += (t.type === "credit" ? 1 : -1) * paise(t.amount);
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [filtered]);
  const savedCount = filtered.length - pending.length;
  function editor(row: Transaction) {
    return (
      <Row
        key={JSON.stringify(row)}
        row={row}
        rule={lookup(row.raw_description)}
        holdings={holdings}
        notify={(text) => {
          setMessage(text);
          if (row.is_verified) setEditing("");
        }}
      />
    );
  }
  function reset() {
    setMonth("");
    setOnlyNew(false);
    setEditing("");
    setBucket("");
    setQuery("");
    setLimit(30);
  }
  return (
    <div className="bank">
      <h1>Bank transactions</h1>
      <p>Import statements and review how each payment fits your plan.</p>
      {!accounts.length ? (
        <div className="panel text-center p-10 mt-6">
          <h2>Add an account first</h2>
          <p className="mb-4">Choose where to record your transactions.</p>
          <Button asChild>
            <a href="#accounts">Go to accounts</a>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-end gap-3 flex-wrap mt-5">
            <label className="min-w-0">
              Account
              <select
                disabled={upload}
                value={account}
                onChange={(e) => {
                  reset();
                  setChosen(e.target.value);
                  setLatest(null);
                  setHistory(false);
                  setMessage("");
                }}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {!upload && (
              <Button
                onClick={() => {
                  setUpload(true);
                  setMessage("");
                }}
              >
                <Upload />
                Import statement
              </Button>
            )}
            <span className="ml-auto text-teal-700" role="status">
              {message}
            </span>
          </div>
          <Locker key={account} account={account} />
          {upload ? (
            <Import
              key={account}
              account={account}
              cancel={() => setUpload(false)}
              done={(text, ids) => {
                reset();
                setHistory(false);
                if (ids.length) {
                  setLatest(new Set(ids));
                  setOnlyNew(true);
                }
                setUpload(false);
                setMessage(text);
              }}
            />
          ) : (
            <>
              <details className="my-4">
                <summary>Saved rules ({rules.length})</summary>
                {!rules.length && (
                  <p>
                    Check Remember rule when verifying a transaction to reuse
                    its tags.
                  </p>
                )}
                {rules.map((r) => (
                  <div key={r.id} className="flex gap-3 items-center break-all">
                    <span>
                      {r.match_keyword} → {r.assigned_merchant} ·{" "}
                      {buckets[r.assigned_bucket]} · {r.assigned_category}{" "}
                      {
                        holdings.find((h) => h.id === r.auto_link_investment_id)
                          ?.name
                      }
                    </span>
                    <Button
                      variant="ghost"
                      aria-label={"Remove rule " + r.match_keyword}
                      onClick={async () => {
                        if (
                          confirm(
                            "Remove this rule? Existing tags will remain.",
                          )
                        )
                          await db.categorization_rules.delete(r.id);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </details>
              <section className="panel review-workspace">
                <div className="p-4 sm:p-6">
                  <div className="flex justify-between gap-3 items-center flex-wrap">
                    <h2>Reconciliation</h2>
                    <span className="text-sm">
                      {pending.length} awaiting review · {savedCount} verified
                    </span>
                    {(query || month || bucket || onlyNew) && (
                      <Button variant="ghost" onClick={reset}>
                        Clear filters
                      </Button>
                    )}
                  </div>
                  <div className="filters">
                    <label>
                      <span className="flex gap-1">
                        <Search size={15} />
                        Search
                      </span>
                      <input
                        type="search"
                        placeholder="Merchant, note, amount…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <label>
                      Month
                      <input
                        type="month"
                        value={month}
                        onChange={(e) => setMonth(e.target.value)}
                      />
                    </label>
                    <label>
                      Filter by bucket
                      <select
                        value={bucket}
                        onChange={(e) => setBucket(e.target.value)}
                      >
                        <option value="">All buckets</option>
                        {Object.entries(buckets).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                <datalist id="categories">
                  {[
                    ...new Set([
                      ...budgets.map((b) => b.category),
                      "Salary",
                      "Interest",
                      "Refund",
                      "Self-transfer",
                      "Other",
                      ...rows.map((r) => r.category),
                    ]),
                  ]
                    .filter(Boolean)
                    .map((c) => (
                      <option key={c} value={c} />
                    ))}
                </datalist>
                <div className="review-switch">
                  <button
                    aria-pressed={!history}
                    onClick={() => setHistory(false)}
                  >
                    To review ({queue.length})
                  </button>
                  <button
                    aria-pressed={history}
                    onClick={() => setHistory(true)}
                  >
                    By category ({savedCount})
                  </button>
                </div>
                <div className="review-split" data-history={history}>
                  <section aria-label="Review queue" className="review-queue">
                    <div className="pane-title">
                      <h3>To review · {queue.length}</h3>
                      {latest && (
                        <select
                          aria-label="Review scope"
                          value={onlyNew ? "latest" : "all"}
                          onChange={(e) =>
                            setOnlyNew(e.target.value === "latest")
                          }
                        >
                          <option value="latest">Latest import</option>
                          <option value="all">
                            All unverified ({pending.length})
                          </option>
                        </select>
                      )}
                    </div>
                    {!queue.length && (
                      <div className="queue-empty">
                        <CheckCircle2 size={28} />
                        <strong>
                          {!rows.length
                            ? "No transactions yet"
                            : onlyNew && pending.length
                              ? "No new entries to review"
                              : query || month || bucket
                                ? "No unverified matches"
                                : "All caught up"}
                        </strong>
                        {onlyNew && pending.length > 0 ? (
                          <Button
                            variant="outline"
                            onClick={() => setOnlyNew(false)}
                          >
                            Show all unverified
                          </Button>
                        ) : (
                          <p>
                            {!rows.length
                              ? "Import a statement to start reviewing."
                              : "Verified transactions are grouped by category."}
                          </p>
                        )}
                      </div>
                    )}
                    {queue.slice(0, limit).map(editor)}
                    {queue.length > limit && (
                      <Button
                        className="m-4"
                        variant="outline"
                        onClick={() => setLimit(limit + 30)}
                      >
                        Show more
                      </Button>
                    )}
                  </section>
                  <section
                    aria-label="Verified by category"
                    className="review-history"
                  >
                    <div className="pane-title">
                      <h3>By category · {savedCount}</h3>
                      <small>Net amount</small>
                    </div>
                    {!groups.length && (
                      <p className="p-5 text-sm">
                        No verified transactions in this view.
                      </p>
                    )}
                    {groups.map((group) => (
                      <details
                        key={group.name.toLowerCase()}
                        className="saved-group"
                      >
                        <summary>
                          <ChevronDown size={16} />
                          <span>
                            {group.name}
                            <small>{group.entries.length} verified</small>
                          </span>
                          <strong>{currency.format(group.net / 100)}</strong>
                        </summary>
                        {group.entries.map((t) =>
                          editing === t.id ? (
                            <div key={t.id} className="saved-editor">
                              <Button
                                variant="ghost"
                                onClick={() => setEditing("")}
                              >
                                Cancel edit
                              </Button>
                              {editor(t)}
                            </div>
                          ) : (
                            <button
                              key={t.id}
                              className="saved-entry"
                              aria-label={
                                "Edit " + t.raw_description + " " + t.txn_date
                              }
                              onClick={() => setEditing(t.id)}
                            >
                              <span>
                                {t.clean_merchant || t.raw_description}
                                <small>
                                  {t.txn_date.split("-").reverse().join("/")} ·{" "}
                                  {buckets[t.bucket]}
                                </small>
                                {t.notes && <small>{t.notes}</small>}
                              </span>
                              <strong>
                                {t.type === "credit" ? "+" : "−"}
                                {currency.format(t.amount)}
                              </strong>
                              <Pencil size={14} />
                            </button>
                          ),
                        )}
                      </details>
                    ))}
                  </section>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
