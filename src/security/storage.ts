import type Dexie from "dexie";
import type { DBCoreTable } from "dexie";
import type { Cipher } from "./crypto";

// Keep only IDs needed for joins and a keyed uniqueness index outside the ciphertext.
export function encryptedStores(db: Dexie, key: Cipher) {
  function encode(table: string, row: Record<string, string>) {
    const {
      id,
      account_id,
      linked_investment_id,
      bank_txn_id,
      investment_id,
      dedupe_hash,
    } = row;
    return {
      id,
      account_id,
      linked_investment_id,
      bank_txn_id,
      investment_id,
      dedupe_hash: dedupe_hash ? key.index(dedupe_hash) : undefined,
      box: key.seal(JSON.stringify([db.name, table, id]), row),
    };
  }
  db.version(2)
    .stores({
      accounts: "id",
      planned_budgets: "id",
      transactions: "id,&dedupe_hash,account_id,linked_investment_id",
      categorization_rules: "id",
      investments: "id",
      investment_logs: "id,investment_id,bank_txn_id",
    })
    .upgrade((tx) => {
      // The version-change transaction either converts all six stores or rolls back.
      const raw = tx.idbtrans;
      for (const name of tx.storeNames) {
        const request = raw.objectStore(name).openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          try {
            cursor.update(encode(name, cursor.value));
            cursor.continue();
          } catch {
            raw.abort();
          }
        };
      }
    });
  db.use({
    stack: "dbcore",
    level: -2,
    name: "encrypted-storage",
    create(core) {
      return {
        ...core,
        table(name): DBCoreTable {
          const table = core.table(name);
          function read(row: { id: string; box: string } | undefined) {
            if (row === undefined) return undefined;
            return key.open(JSON.stringify([db.name, name, row.id]), row.box);
          }
          return {
            ...table,
            mutate(req) {
              if (req.type === "add" || req.type === "put")
                return table.mutate({
                  ...req,
                  values: req.values.map((row) => encode(name, row)),
                });
              return table.mutate(req);
            },
            get: (req) => table.get(req).then(read),
            getMany: (req) => table.getMany(req).then((rows) => rows.map(read)),
            query: (req) =>
              table
                .query(req)
                .then((res) =>
                  req.values ? { ...res, result: res.result.map(read) } : res,
                ),
            openCursor: (req) =>
              table.openCursor(req).then((cursor) => {
                if (!cursor || !req.values) return cursor;
                return new Proxy(cursor, {
                  get(target, prop) {
                    if (prop === "value") return read(target.value);
                    const value = Reflect.get(target, prop, target);
                    return typeof value === "function"
                      ? value.bind(target)
                      : value;
                  },
                });
              }),
          };
        },
      };
    },
  });
}
