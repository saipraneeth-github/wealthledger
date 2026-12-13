import { tabs, validate, type Snapshot } from "./snapshot";
import { starterBudgets } from "../db";
type Base = Record<string, string>;
export type Choice = "device" | "sheet";
function rows(s: Snapshot) {
  const result = new Map<string, { id: string }>();
  for (const tab of tabs)
    for (const r of s[tab]) result.set(tab + ":" + r.id, r);
  return result;
}
export async function fingerprint(s: Snapshot): Promise<Base> {
  const entries = [...rows(s)].map(([id, row]) => [id, JSON.stringify(row)]);
  entries.push(["income", String(s.income)]);
  const out: Base = {};
  const enc = new TextEncoder();
  for (let i = 0; i < entries.length; i += 200) {
    await Promise.all(
      entries.slice(i, i + 200).map(async ([id, content]) => {
        const bytes = await crypto.subtle.digest(
          "SHA-256",
          enc.encode(content),
        );
        out[id] = btoa(String.fromCharCode(...new Uint8Array(bytes)));
      }),
    );
  }
  return out;
}
function pristine(s: Snapshot) {
  return (
    !s.income &&
    tabs.every((t) =>
      t === "planned_budgets"
        ? JSON.stringify(s[t]) === JSON.stringify(starterBudgets())
        : !s[t].length,
    )
  );
}
export async function reconcile(
  local: Snapshot,
  remote: Snapshot,
  base?: Base,
  choice?: Choice,
) {
  const [a, b] = await Promise.all([fingerprint(local), fingerprint(remote)]);
  const left = rows(local),
    right = rows(remote);
  const conflicts: string[] = [];
  let push = 0,
    pull = 0,
    deletions = 0;
  const initial = !base && pristine(local);
  function pick(id: string) {
    if (a[id] === b[id]) return "device";
    let use: Choice;
    if (initial) use = "sheet";
    else if (
      a[id] === base?.[id] ||
      (!base && id === "income" && !local.income)
    )
      use = "sheet";
    else if (
      b[id] === base?.[id] ||
      (!base && id === "income" && !remote.income)
    )
      use = "device";
    else {
      conflicts.push(id);
      use = choice ?? "device";
    }
    if (use === "sheet") {
      pull++;
      if (!b[id]) deletions++;
    } else {
      push++;
      if (!a[id]) deletions++;
    }
    return use;
  }
  const merged: Record<string, unknown> = {
    format: local.format,
    income: pick("income") === "device" ? local.income : remote.income,
  };
  const groups = new Map<string, unknown[]>(tabs.map((t) => [t, []]));
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const r = (pick(id) === "sheet" ? right : left).get(id);
    if (r) groups.get(id.split(":")[0])!.push(r);
  }
  for (const [name, items] of groups) merged[name] = items;
  return {
    push,
    pull,
    deletions,
    conflicts,
    next: conflicts.length && !choice ? null : validate(merged),
  };
}
