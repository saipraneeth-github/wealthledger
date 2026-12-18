import { gcm } from "@noble/ciphers/aes.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const utf = new TextEncoder();
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
function encode(value: Uint8Array) {
  let raw = "";
  for (let i = 0; i < value.length; i += 16384)
    raw += String.fromCharCode(...value.subarray(i, i + 16384));
  return btoa(raw);
}
function decode(text: string) {
  const raw = atob(text);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
export const salt = () => encode(random(16));
export async function deriveKey(pass: string, salt: string) {
  const bytes = utf.encode(pass);
  try {
    const input = await crypto.subtle.importKey("raw", bytes, "PBKDF2", false, [
      "deriveBits",
    ]);
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: decode(salt),
          iterations: 600000,
        },
        input,
        512,
      ),
    );
    return new Cipher(bits);
  } finally {
    bytes.fill(0);
  }
}
// Synchronous record operations keep IndexedDB transactions alive.
export class Cipher {
  private material: Uint8Array;
  constructor(bits: Uint8Array) {
    this.material = bits;
  }
  destroy() {
    this.material.fill(0);
    this.material = new Uint8Array(0);
  }
  index(value: string) {
    return bytesToHex(
      hmac(sha256, this.material.subarray(32), utf.encode(value)),
    );
  }
  seal(context: string, value: unknown) {
    const iv = random(12);
    const plain = utf.encode(JSON.stringify(value));
    try {
      return (
        "WL1." +
        encode(iv) +
        "." +
        encode(
          gcm(this.material.subarray(0, 32), iv, utf.encode(context)).encrypt(
            plain,
          ),
        )
      );
    } finally {
      plain.fill(0);
    }
  }
  open(context: string, box: string): unknown {
    const [version, iv, data, ...extra] = box.split(".");
    if (version !== "WL1" || !data || extra.length || iv.length !== 16)
      throw Error("Invalid encrypted record");
    const plain = gcm(
      this.material.subarray(0, 32),
      decode(iv),
      utf.encode(context),
    ).decrypt(decode(data));
    try {
      return JSON.parse(new TextDecoder().decode(plain));
    } finally {
      plain.fill(0);
    }
  }
}
const backupFormat = "WealthLedger/encrypted/1";
export async function encryptedBackup(pass: string, snapshot: unknown) {
  const s = salt(),
    key = await deriveKey(pass, s);
  try {
    return {
      format: backupFormat,
      salt: s,
      data: key.seal(backupFormat, snapshot),
    };
  } finally {
    key.destroy();
  }
}
export function isEncrypted(
  value: unknown,
): value is { format: string; salt: string; data: string } {
  return (
    !!value &&
    typeof value === "object" &&
    "format" in value &&
    value.format === backupFormat &&
    "salt" in value &&
    typeof value.salt === "string" &&
    value.salt.length === 24 &&
    "data" in value &&
    typeof value.data === "string"
  );
}
export async function readEncrypted(pass: string, value: unknown) {
  if (!isEncrypted(value)) throw Error();
  const key = await deriveKey(pass, value.salt);
  try {
    return key.open(backupFormat, value.data);
  } finally {
    key.destroy();
  }
}
