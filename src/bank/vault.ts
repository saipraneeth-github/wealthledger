import { preferences, scopedKey } from "../workspace";
const storeKey = "wealthledger.pdf-locker.v1";
const encoder = new TextEncoder();
type Secrets = Record<string, Record<string, string>>;
type Envelope = { salt: string; iv: string; data: string };
const encode = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function decode(hex: string) {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) throw Error();
  return Uint8Array.from(hex.match(/../g)!, (piece) => parseInt(piece, 16));
}
const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));
export async function derive(pass: string, salt: string) {
  const input = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: decode(salt), iterations: 600000 },
    input,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(
  key: CryptoKey,
  salt: string,
  values: Secrets,
): Promise<Envelope> {
  const iv = random(12);
  const bytes = encoder.encode(JSON.stringify(values));
  try {
    const encrypted = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: encoder.encode(scopedKey(storeKey)),
      },
      key,
      bytes,
    );
    return { salt, iv: encode(iv), data: encode(new Uint8Array(encrypted)) };
  } finally {
    bytes.fill(0);
  }
}
export async function open(key: CryptoKey, box: Envelope): Promise<Secrets> {
  const bytes = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(box.iv),
        additionalData: encoder.encode(scopedKey(storeKey)),
      },
      key,
      decode(box.data),
    ),
  );
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally {
    bytes.fill(0);
  }
}
export async function fingerprint(file: File) {
  return encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
    ),
  );
}

let key: CryptoKey | null = null;
let timeout: ReturnType<typeof setTimeout>;
let expiry = 0;
let generation = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const state = () =>
  key ? "open" : preferences.getItem(storeKey) ? "locked" : "new";
export function lock() {
  generation++;
  clearTimeout(timeout);
  key = null;
  emit();
}
function refresh() {
  clearTimeout(timeout);
  expiry = Date.now() + 600000;
  timeout = setTimeout(lock, 600000);
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", lock);
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key.endsWith("." + storeKey)) lock();
  });
  document.addEventListener("visibilitychange", () => {
    if (Date.now() >= expiry) lock();
  });
}
export async function unlock(pass: string, create: boolean) {
  const token = generation;
  const raw = preferences.getItem(storeKey);
  if (create !== !raw || pass.length < 12) throw Error();
  const box: Envelope | null = raw ? JSON.parse(raw) : null;
  const salt = box?.salt ?? encode(random(16));
  const derived = await derive(pass, salt);
  if (box) await open(derived, box);
  const initial = box ? null : await seal(derived, salt, {});
  if (token !== generation || preferences.getItem(storeKey) !== raw)
    throw Error();
  if (initial) preferences.setItem(storeKey, JSON.stringify(initial));
  key = derived;
  refresh();
  emit();
}
async function access(account: string, change?: (values: Secrets) => void) {
  const current = key;
  if (!current || Date.now() >= expiry) {
    lock();
    throw Error();
  }
  const raw = preferences.getItem(storeKey)!;
  const box: Envelope = JSON.parse(raw);
  const values = await open(current, box);
  change?.(values);
  const next = change ? await seal(current, box.salt, values) : null;
  if (current !== key || raw !== preferences.getItem(storeKey)) throw Error();
  if (next) preferences.setItem(storeKey, JSON.stringify(next));
  refresh();
  return values[account] ?? {};
}
export async function candidate(account: string, hash: string, index: number) {
  const entries = await access(account);
  return [
    ...new Set(
      [entries[hash], ...Object.values(entries).reverse()].filter(Boolean),
    ),
  ][index];
}
export async function remember(
  account: string,
  hash: string,
  password: string,
) {
  await access(account, (values) => {
    values[account] = { ...values[account], [hash]: password };
  });
}
export async function forget(account: string) {
  await access(account, (values) => {
    delete values[account];
  });
}
export function reset() {
  preferences.removeItem(storeKey);
  lock();
}
