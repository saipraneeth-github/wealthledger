import {
  tabs,
  schemas,
  validate,
  DataError,
  type Tab,
  type Snapshot,
} from "./snapshot";
const endpoint = "https://sheets.googleapis.com/v4/spreadsheets";
export const scope = "https://www.googleapis.com/auth/spreadsheets";
export function sheetId(input: string) {
  const id = input
    .trim()
    .match(
      /^(?:https:\/\/docs\.google\.com\/spreadsheets\/d\/)?([\w-]{15,200})(?:[/?#].*)?$/,
    )?.[1];
  if (!id)
    throw new DataError(
      "Enter a Google Sheet ID or its full Google Sheets URL.",
    );
  return id;
}
type Token = { access_token: string; expires_in: number; error?: string };
type GIS = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (t: Token) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
    };
  };
};
declare global {
  interface Window {
    google?: GIS;
  }
}
export function loadGoogle(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(
        new DataError("Google sign-in unavailable. Check your connection."),
      );
    };
    document.head.appendChild(script);
  });
}
export function authorize(client_id: string): Promise<Token> {
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(
        new DataError(
          "Google authorization did not finish. Check the client ID, consent and popup permissions.",
        ),
      );
    window
      .google!.accounts.oauth2.initTokenClient({
        client_id,
        scope,
        callback: (t) => (t.access_token ? resolve(t) : fail()),
        error_callback: fail,
      })
      .requestAccessToken();
  });
}
type Primitive = string | number | boolean;
type Grid = Primitive[][];
type Info = {
  sheetId: number;
  title: string;
  gridProperties: { rowCount: number; columnCount: number };
};
const fields = (tab: Tab) => Object.keys(schemas[tab].shape);
export function grid(tab: Tab, s: Snapshot): Grid {
  const cols = fields(tab);
  const grid: Grid = [[...cols]];
  if (tab === "planned_budgets") grid[0].push("monthly_income", s.income);
  for (const row of s[tab]) {
    const obj: Record<string, unknown> = { ...row };
    grid.push(
      cols.map((k) => {
        const value = obj[k];
        return value == null
          ? ""
          : typeof value === "object"
            ? JSON.stringify(value)
            : (value as Primitive);
      }),
    );
  }
  return grid;
}
export function decode(grids: Grid[]): Snapshot {
  const snapshot: Record<string, unknown> = { format: "WealthLedger/1" };
  tabs.forEach((tab, i) => {
    const [header, ...rows] = grids[i] ?? [];
    const cols = fields(tab);
    const fail = () =>
      new DataError(
        "Unexpected layout in " +
          tab +
          ". Use an unmodified WealthLedger master sheet.",
      );
    if (
      !header ||
      cols.some((c, j) => header[j] !== c) ||
      header.length !== cols.length + (tab === "planned_budgets" ? 2 : 0)
    )
      throw fail();
    if (tab === "planned_budgets") {
      if (header[cols.length] !== "monthly_income") throw fail();
      snapshot.income = header[cols.length + 1];
    }
    snapshot[tab] = rows
      .filter((row) => row.some((v) => v !== ""))
      .map((row) => {
        if (row.length > cols.length) throw fail();
        return Object.fromEntries(
          cols.map((col, j) => {
            let v: unknown = row[j] ?? "";
            if (col === "valuations") {
              if (!v) return [col, undefined];
              try {
                v = JSON.parse(String(v));
              } catch {
                throw fail();
              }
            } else if (
              [
                "bank_txn_id",
                "linked_investment_id",
                "auto_link_investment_id",
              ].includes(col) &&
              v === ""
            )
              v = null;
            return [col, v];
          }),
        );
      });
  });
  return validate(snapshot);
}
function cellRows(tab: Tab, s: Snapshot) {
  return grid(tab, s).map((row, i) => ({
    values: row.map((value) => ({
      userEnteredValue:
        typeof value === "string"
          ? { stringValue: value }
          : typeof value === "boolean"
            ? { boolValue: value }
            : { numberValue: value },
      ...(i
        ? {}
        : {
            userEnteredFormat: {
              backgroundColor: { red: 0.055, green: 0.23, blue: 0.25 },
              textFormat: {
                bold: true,
                foregroundColor: { red: 1, green: 1, blue: 1 },
              },
            },
          }),
    })),
  }));
}
async function api<T>(token: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(endpoint + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok)
    throw new DataError(
      response.status === 401
        ? "Sign in again to renew Google access."
        : response.status === 403
          ? "Enable Sheets API and check your permission to edit this sheet."
          : response.status === 404
            ? "Sheet not found. Check the ID and Google account."
            : "Google Sheets request failed (" +
              response.status +
              "). Retry after checking your sheet.",
    );
  return response.json();
}
export async function createMaster(token: string, s: Snapshot) {
  const result = await api<{ spreadsheetId: string }>(token, "", {
    properties: { title: "WealthLedger · Master" },
    sheets: tabs.map((title) => ({
      properties: {
        title,
        gridProperties: {
          rowCount: Math.max(1000, s[title].length + 1),
          columnCount: 26,
          frozenRowCount: 1,
        },
      },
      data: [{ rowData: cellRows(title, s) }],
    })),
  });
  return sheetId(result.spreadsheetId);
}
export async function readMaster(token: string, id: string) {
  const path = "/" + sheetId(id);
  const meta = await api<{ sheets: { properties: Info }[] }>(
    token,
    path + "?fields=sheets(properties(sheetId,title,gridProperties))",
  );
  const info = meta.sheets.map((s) => s.properties);
  const found = tabs.filter((title) => info.some((i) => i.title === title));
  if (found.length !== tabs.length && found.length !== 0)
    throw new DataError(
      "This sheet has an incomplete ledger. Use a separate blank sheet or a complete master.",
    );
  const params = new URLSearchParams({
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  for (const tab of found.length ? tabs : info.map((i) => i.title))
    params.append("ranges", "'" + tab.replaceAll("'", "''") + "'");
  const result = await api<{ valueRanges: { values?: Grid }[] }>(
    token,
    path + "/values:batchGet?" + params,
  );
  const grids = result.valueRanges.map((v) => v.values ?? []);
  if (!found.length) {
    if (grids.some((g) => g.length))
      throw new DataError(
        "This spreadsheet already contains other data. Select an empty spreadsheet or a WealthLedger master.",
      );
    return { info, snapshot: null };
  }
  return { info, snapshot: decode(grids) };
}
export async function writeMaster(
  token: string,
  id: string,
  info: Info[],
  s: Snapshot,
) {
  const requests: unknown[] = [];
  let nextId = Math.max(...info.map((x) => x.sheetId)) + 1;
  for (const tab of tabs) {
    const existing = info.find((i) => i.title === tab);
    const sheetId = existing?.sheetId ?? nextId++;
    const rows = cellRows(tab, s);
    if (!existing)
      requests.push({
        addSheet: {
          properties: {
            sheetId,
            title: tab,
            gridProperties: {
              rowCount: Math.max(1000, rows.length),
              columnCount: 26,
              frozenRowCount: 1,
            },
          },
        },
      });
    else {
      if (existing.gridProperties.rowCount < rows.length)
        requests.push({
          appendDimension: {
            sheetId,
            dimension: "ROWS",
            length: rows.length - existing.gridProperties.rowCount,
          },
        });
      if (existing.gridProperties.columnCount < rows[0].values.length)
        requests.push({
          appendDimension: {
            sheetId,
            dimension: "COLUMNS",
            length: rows[0].values.length - existing.gridProperties.columnCount,
          },
        });
    }
    requests.push({
      updateCells: { range: { sheetId }, rows, fields: "userEnteredValue" },
    });
    requests.push({
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: [rows[0]],
        fields: "userEnteredFormat",
      },
    });
  }
  await api(token, "/" + sheetId(id) + ":batchUpdate", { requests });
}
