import type { Cipher } from "./security/crypto";
export type Identity = {
  sub: string;
  email: string;
  client: string;
  localOnly?: boolean;
};
export const clientKey = "wealthledger.client";
export const demoKey = "wealthledger.demo";
let namespace = "";
let identity: Identity | null = null;
export const currentUser = () => identity;

// A document can only bind to one ledger. Switching users starts a fresh document.
export async function workspaceName(user: Identity | null) {
  const id = user
    ? Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode("google:" + user.sub),
          ),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("")
    : "demo";
  return "WealthLedger.v2." + id;
}
let cipher: Cipher | undefined;
const protect = (key: string) =>
  key === "monthlyIncome" ||
  key === "forecast.v1" ||
  key.startsWith("wealthledger.sync.") ||
  key.startsWith("columns:");
export async function bindWorkspace(user: Identity | null, key?: Cipher) {
  if (user && !key) throw Error("Unlock required");
  if (namespace) throw Error("Reload before switching workspaces.");
  namespace = await workspaceName(user);
  cipher = key;
  if (key) {
    const prefix = namespace + ".";
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(prefix) || !protect(name.slice(prefix.length)))
        continue;
      const raw = localStorage.getItem(name);
      if (raw === null) continue;
      if (raw.startsWith("WL1.")) {
        key.open(name, raw);
        continue;
      }
      localStorage.setItem(name, key.seal(name, raw));
    }
  }
  identity = user;
  return namespace;
}

export function scopedKey(key: string) {
  if (!namespace && import.meta.env.MODE !== "test")
    throw Error("Workspace required");
  return namespace + "." + key;
}
export const preferences = {
  getItem: (key: string) => {
    const name = scopedKey(key),
      raw = localStorage.getItem(name);
    if (!cipher || !protect(key) || raw === null) return raw;
    const value = cipher.open(name, raw);
    if (typeof value !== "string") throw Error("Bad preference");
    return value;
  },
  setItem: (key: string, value: string) =>
    localStorage.setItem(
      scopedKey(key),
      cipher && protect(key) ? cipher.seal(scopedKey(key), value) : value,
    ),
  removeItem: (key: string) => localStorage.removeItem(scopedKey(key)),
};
