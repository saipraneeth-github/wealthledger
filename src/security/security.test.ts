import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { Ledger } from "../db";
import { Cipher, encryptedBackup, readEncrypted } from "./crypto";
test("v1 conversion, raw persisted records, wrong key and context binding", async () => {
  const name = "migration-test";
  const legacy = new Ledger(name);
  await legacy.planned_budgets.update("0-0-0", {
    category: "Hidden rent",
    planned_amount: 34567,
  });
  legacy.close();
  const key = new Cipher(crypto.getRandomValues(new Uint8Array(64)));
  const secured = new Ledger(name, key);
  const row = await secured.planned_budgets.get("0-0-0");
  expect(row?.category).toEqual("Hidden rent");
  const raw = await new Promise<string>((resolve) => {
    const req = secured
      .backendDB()
      .transaction("planned_budgets")
      .objectStore("planned_budgets")
      .get("0-0-0");
    req.onsuccess = () => resolve(JSON.stringify(req.result));
  });
  expect(raw).not.toMatch(/Hidden rent|planned_amount/);
  expect(() => key.open("different", JSON.parse(raw).box)).toThrow();
  secured.close();
  const other = new Ledger(
    name,
    new Cipher(crypto.getRandomValues(new Uint8Array(64))),
  );
  await expect(other.planned_budgets.toArray()).rejects.toThrow();
  await other.delete();
});
test("encrypted backup round trip rejects incorrect password and modified ciphertext", async () => {
  const pass = "test-only phrase";
  const data = { income: 9999, notes: "Secret phrase" };
  const box = await encryptedBackup(pass, data);
  expect(JSON.stringify(box)).not.toContain(data.notes);
  expect(await readEncrypted(pass, box)).toEqual(data);
  await expect(readEncrypted("incorrect", box)).rejects.toThrow();
  await expect(
    readEncrypted(pass, { ...box, data: box.data.slice(0, -6) + "abcd" }),
  ).rejects.toThrow();
}, 30000);
