import { preferences } from "../workspace";
import { db } from "../db";
import { snapshot, replace, DataError, tabs, type Snapshot } from "./snapshot";
import {
  defaultSheetTitle,
  readMaster,
  writeMaster,
  createMaster,
} from "./sheets";
import { fingerprint, reconcile, type Choice } from "./merge";

const prefix = "wealthledger.sync.";
export const lastId = () => preferences.getItem(prefix + "sheet") ?? "";
export const lastTitle = () => preferences.getItem(prefix + "title");
export const lastTime = () => preferences.getItem(prefix + "time");
export function disconnect() {
  preferences.removeItem(prefix + "sheet");
  preferences.removeItem(prefix + "title");
  preferences.removeItem(prefix + "base");
  preferences.removeItem(prefix + "time");
}
async function checkpoint(id: string, s: Snapshot, title: string) {
  const base = await fingerprint(s);
  preferences.removeItem(prefix + "base");
  preferences.setItem(prefix + "sheet", id);
  preferences.setItem(prefix + "title", title);
  preferences.setItem(prefix + "base", JSON.stringify(base));
  preferences.setItem(prefix + "time", new Date().toISOString());
}
export async function create(token: string) {
  const s = await snapshot(db);
  const id = await createMaster(token, s);
  await checkpoint(id, s, defaultSheetTitle);
  return id;
}
export async function prepare(token: string, id: string, choice?: Choice) {
  const local = await snapshot(db);
  const remote = await readMaster(token, id);
  if (id === lastId() && remote.title)
    preferences.setItem(prefix + "title", remote.title);
  const base = id === lastId() ? preferences.getItem(prefix + "base") : null;
  if (!remote.snapshot && base)
    throw new DataError(
      "The connected master no longer contains the expected tabs. Check the sheet before reconnecting.",
    );
  const result = remote.snapshot
    ? await reconcile(
        local,
        remote.snapshot,
        base ? JSON.parse(base) : undefined,
        choice,
      )
    : {
        push: tabs.reduce((n, t) => n + local[t].length, 1),
        pull: 0,
        deletions: 0,
        conflicts: [],
        next: local,
      };
  return { ...result, id, local, remote };
}
export type Preview = Awaited<ReturnType<typeof prepare>>;
export async function apply(token: string, preview: Preview) {
  const { next, id, local, remote, push, pull } = preview;
  if (!next) throw new DataError("Choose how to resolve conflicts.");
  if (push || pull) {
    const latest = await readMaster(token, id);
    if (
      JSON.stringify(latest) !== JSON.stringify(remote) ||
      JSON.stringify(await snapshot(db)) !== JSON.stringify(local)
    )
      throw new DataError(
        "Data changed since preview. Run the comparison again.",
      );
    if (push) await writeMaster(token, id, latest.info, next);
    if (pull) await replace(db, next, local);
  }
  await checkpoint(id, next, remote.title);
}
