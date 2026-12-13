// Adapted from the Liquor POS statement engine. Browser-only normalization and balance checks.
import { Decimal } from "decimal.js";

// ─── TYPES ──────────────────────────────────────────────────────────────────

export interface ParsedLine {
  lineNo: number; // 1-based position in the statement after ordering
  txnDate: string; // YYYY-MM-DD
  valueDate: string | null;
  narration: string;
  reference: string | null;
  debit: string; // money OUT of the account, 2dp ('0.00' when the line is a credit)
  credit: string; // money INTO the account
  balance: string | null; // running balance after the line, when the statement shows one
  confidence: number; // 0..1: how sure the parser is about the amount and its direction
  flags: string[]; // e.g. DIRECTION_GUESSED, BOTH_SIDES
}

export interface ColumnMapping {
  date?: number;
  valueDate?: number;
  narration?: number;
  reference?: number;
  debit?: number;
  credit?: number;
  amount?: number; // single amount column…
  drCr?: number; // …with a Dr/Cr indicator column (or a sign / Dr-Cr suffix on the amount)
  balance?: number;
}
export type ColumnKey = keyof ColumnMapping;
export const COLUMN_KEYS: ColumnKey[] = [
  "date",
  "valueDate",
  "narration",
  "reference",
  "debit",
  "credit",
  "amount",
  "drCr",
  "balance",
];

export interface BalanceHints {
  opening: string | null;
  closing: string | null;
}

export interface BalanceCheck {
  status: "PASS" | "FAIL" | "UNVERIFIABLE";
  message: string;
  checked: number; // lines whose running balance was compared
  breaks: { lineNo: number; expected: string; actual: string }[];
  opening: string | null;
  closing: string | null;
  computedClosing: string | null; // opening + credits − debits
  totalDebit: string;
  totalCredit: string;
}

const D = (v: Decimal.Value) => new Decimal(v);
const TOL = new Decimal("0.005");
const money2 = (d: Decimal) =>
  d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

// ─── AMOUNTS ────────────────────────────────────────────────────────────────

export interface MoneyToken {
  value: Decimal;
  side: "DR" | "CR" | null;
  negative: boolean;
}

/**
 * "1,23,456.78", "₹ 1,234.00", "Rs. 500", "(500.00)", "-500", "500.00-", "1,000.00 Cr", "Dr 250.00".
 * Returns null for blanks, dashes and anything that is not a plain number (so a date never parses as money).
 * `value` is always the absolute amount; sign and Dr/Cr are reported separately.
 */
export function parseMoney(raw: string | null | undefined): MoneyToken | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s || /^(-+|nil|na|n\/a|null|\.|--)$/i.test(s)) return null;

  let side: "DR" | "CR" | null = null;
  // "1,000.00 Cr", "1,000.00Cr", "1,000.00 (Dr)": the marker may touch the number, so no word boundary before it
  const suffix = s.match(/^(.*?\d)[\s(]*(dr|cr|debit|credit)\b\.?\)?\s*$/i);
  const prefix = s.match(/^\s*\(?\b(dr|cr|debit|credit)\b\.?\)?\s*(.*)$/i);
  if (suffix && suffix[1].trim()) {
    side = /^d/i.test(suffix[2]) ? "DR" : "CR";
    s = suffix[1];
  } else if (prefix && prefix[2].trim()) {
    side = /^d/i.test(prefix[1]) ? "DR" : "CR";
    s = prefix[2];
  }

  s = s.replace(/₹|rs\.?|inr|`/gi, "").trim();
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1);
  }
  s = s.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return { value: D(s), side, negative };
}

/** A token that is clearly an amount (has decimals or comma grouping) — used when guessing columns from content. */
export function looksLikeMoney(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const t = String(raw).trim();
  if (!/\.\d{1,2}\s*(dr|cr)?\)?$/i.test(t) && !/\d,\d{2,3}/.test(t))
    return false;
  return parseMoney(t) !== null;
}

function parseSide(raw: string | null | undefined): "DR" | "CR" | null {
  const t = (raw ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/^(dr|d|debit|db|w|wd|wdl|withdrawal|out|paid\s*out)\.?$/.test(t))
    return "DR";
  if (/^(cr|c|credit|cd|dep|deposit|in|paid\s*in)\.?$/.test(t)) return "CR";
  return null;
}

// ─── DATES ──────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  )
    return null;
  return dt.toISOString().slice(0, 10);
}

function fullYear(y: number): number {
  if (y >= 100) return y;
  return y <= 69 ? 2000 + y : 1900 + y;
}

/**
 * Dates in every layout banks use: 31/03/2026, 31-03-26, 31.03.2026, 31 Mar 2026, 31-Mar-26, Mar 31, 2026,
 * 2026-03-31, with or without a time, and Excel serial numbers. Ambiguous 04/05/2026 follows `dayFirst` (India: true).
 */
export function parseBankDate(
  raw: string | null | undefined,
  dayFirst = true,
): string | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s
    .replace(
      /[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?(z|[+-]\d{2}:?\d{2})?$/i,
      "",
    )
    .trim();

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);

  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/);
  if (m) {
    const a = +m[1],
      b = +m[2],
      y = fullYear(+m[3]);
    if (a > 12) return iso(y, b, a);
    if (b > 12) return iso(y, a, b);
    return dayFirst ? iso(y, b, a) : iso(y, a, b);
  }

  m = s.match(/^(\d{1,2})[-/. ,]*([A-Za-z]{3,9})\.?[-/. ,]*(\d{2,4})$/);
  if (m && MONTHS[m[2].toLowerCase()])
    return iso(fullYear(+m[3]), MONTHS[m[2].toLowerCase()], +m[1]);

  m = s.match(
    /^([A-Za-z]{3,9})\.?[-/. ,]*(\d{1,2})(?:st|nd|rd|th)?[-/. ,]+(\d{2,4})$/,
  );
  if (m && MONTHS[m[1].toLowerCase()])
    return iso(fullYear(+m[3]), MONTHS[m[1].toLowerCase()], +m[2]);

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel serial day number
    const n = Math.floor(Number(s));
    if (n > 25000 && n < 60000)
      return new Date(Date.UTC(1899, 11, 30) + n * 86_400_000)
        .toISOString()
        .slice(0, 10);
  }
  return null;
}

/** Day-first unless the data proves month-first (some second component > 12 while the first is ≤ 12). */
export function detectDayFirst(samples: string[]): boolean {
  let dayFirst = 0;
  let monthFirst = 0;
  for (const s of samples) {
    const m = s.trim().match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/);
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dayFirst++;
    else if (+m[2] > 12 && +m[1] <= 12) monthFirst++;
  }
  return monthFirst <= dayFirst;
}

export function addDays(isoDate: string, days: number): string {
  return new Date(
    new Date(`${isoDate}T00:00:00Z`).getTime() + days * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() -
      new Date(`${a}T00:00:00Z`).getTime()) /
      86_400_000,
  );
}

// ─── HEADER / COLUMN DETECTION ──────────────────────────────────────────────

// Ordered: the first matching rule wins, so specific phrases come before generic ones.
const HEADER_RULES: Array<[ColumnKey, RegExp]> = [
  ["valueDate", /value\s*(date|dt)|^value$/],
  [
    "date",
    /^(txn|trans|transaction|tran|posting|post|booking|entry|posted)?\s*(date|dt)\b|transaction\s*date|txn\s*date|date\s*of\s*transaction|^date/,
  ],
  [
    "drCr",
    /^(dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|credit\s*\/\s*debit|type|txn\s*type|transaction\s*type|tran\s*type|dr\s*cr|cr\s*dr|indicator|dr\/cr\s*(flag|indicator))$/,
  ],
  [
    "reference",
    /\bchq\b|cheque|check\s*(no|num)|\bref(erence)?\b|\butr\b|instrument|txn\s*id|transaction\s*id|tran\s*id|\bchq\s*no/,
  ],
  ["balance", /balance|^bal\b|\bbal\.?$|running/],
  [
    "debit",
    /debit|withdraw|paid\s*out|money\s*out|^dr\.?$|^dr\b|amount\s*debited|outflow/,
  ],
  [
    "credit",
    /credit|deposit|paid\s*in|money\s*in|^cr\.?$|^cr\b|amount\s*credited|inflow/,
  ],
  ["amount", /^(transaction\s*|txn\s*|tran\s*)?(amount|amt)\b|amount\s*\(/],
  [
    "narration",
    /narration|description|particular|remark|detail|narrative|beneficiary|memo|payee/,
  ],
];

export function classifyHeader(cell: string): ColumnKey | null {
  const t = cell
    .toLowerCase()
    .replace(/[._*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return null;
  for (const [key, re] of HEADER_RULES) if (re.test(t)) return key;
  return null;
}

export interface MappingResult {
  headerRow: number; // index in `rows`; -1 when the columns were inferred from content
  headers: string[];
  mapping: ColumnMapping;
  method: "HEADER" | "CONTENT" | "MANUAL";
  confidence: number; // 0..1
  warnings: string[];
}

/** Finds the header row among the first 60 rows (statements start with account details / address blocks). */
export function findHeaderRow(
  rows: string[][],
): { headerRow: number; mapping: ColumnMapping; headers: string[] } | null {
  let best: {
    headerRow: number;
    mapping: ColumnMapping;
    headers: string[];
    score: number;
  } | null = null;
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const mapping: ColumnMapping = {};
    rows[i].forEach((cell, idx) => {
      const key = classifyHeader(cell);
      if (key && mapping[key] === undefined) mapping[key] = idx;
    });
    if (mapping.date === undefined) continue;
    const hasMoney =
      mapping.debit !== undefined ||
      mapping.credit !== undefined ||
      mapping.amount !== undefined;
    if (!hasMoney) continue;
    // Separate debit/credit columns beat a single amount column
    if (
      (mapping.debit !== undefined || mapping.credit !== undefined) &&
      mapping.amount !== undefined
    )
      delete mapping.amount;
    const score = Object.keys(mapping).length;
    if (score >= 3 && (!best || score > best.score))
      best = { headerRow: i, mapping, headers: rows[i], score };
  }
  return best
    ? {
        headerRow: best.headerRow,
        mapping: best.mapping,
        headers: best.headers,
      }
    : null;
}

/** When there is no recognisable header: guess the columns from what the cells look like. */
export function inferMappingFromContent(
  rows: string[][],
  dayFirst = true,
): { mapping: ColumnMapping; confidence: number } | null {
  const sample = rows.slice(0, 300);
  const width = Math.max(0, ...sample.map((r) => r.length));
  if (width < 3) return null;
  const stats = Array.from({ length: width }, (_, c) => {
    const cells = sample.map((r) => (r[c] ?? "").trim()).filter(Boolean);
    const n = Math.max(1, cells.length);
    return {
      c,
      filled: cells.length,
      dateRatio:
        cells.filter(
          (x) => parseBankDate(x, dayFirst) !== null && !looksLikeMoney(x),
        ).length / n,
      moneyRatio: cells.filter(looksLikeMoney).length / n,
      avgLen: cells.reduce((a, x) => a + x.length, 0) / n,
    };
  });
  const dateCols = stats
    .filter((s) => s.dateRatio >= 0.6 && s.filled >= 3)
    .map((s) => s.c);
  if (dateCols.length === 0) return null;
  // A debit or credit column is legitimately sparse (a statement may have only two deposits), so one filled cell is enough
  const moneyCols = stats
    .filter(
      (s) => s.moneyRatio >= 0.3 && s.filled >= 1 && !dateCols.includes(s.c),
    )
    .map((s) => s.c);
  if (moneyCols.length === 0) return null;
  const mapping: ColumnMapping = { date: dateCols[0] };
  if (dateCols[1] !== undefined) mapping.valueDate = dateCols[1];

  // How often are two columns filled on the SAME row? Debit and credit almost never are (one side per line);
  // an amount and its running balance almost always are. This tells the two layouts apart.
  const cellFilled = (r: string[], c: number) => looksLikeMoney(r[c]);
  const overlap = (a: number, b: number) => {
    let both = 0;
    let either = 0;
    for (const r of sample) {
      const x = cellFilled(r, a);
      const y = cellFilled(r, b);
      if (x || y) either++;
      if (x && y) both++;
    }
    return either === 0 ? 0 : both / either;
  };

  if (moneyCols.length >= 3) {
    mapping.balance = moneyCols[moneyCols.length - 1];
    mapping.debit = moneyCols[moneyCols.length - 3];
    mapping.credit = moneyCols[moneyCols.length - 2];
  } else if (moneyCols.length === 2) {
    if (overlap(moneyCols[0], moneyCols[1]) < 0.25) {
      // mutually exclusive → Debit | Credit, with no running balance
      mapping.debit = moneyCols[0];
      mapping.credit = moneyCols[1];
    } else {
      // filled together → Amount | Balance
      mapping.amount = moneyCols[0];
      mapping.balance = moneyCols[1];
    }
  } else {
    mapping.amount = moneyCols[0];
  }
  const used = new Set(Object.values(mapping));
  const text = stats
    .filter((s) => !used.has(s.c) && s.moneyRatio < 0.3 && s.filled >= 3)
    .sort((a, b) => b.avgLen - a.avgLen);
  if (text[0]) mapping.narration = text[0].c;
  if (text[1] && text[1].avgLen < 40) mapping.reference = text[1].c;
  return { mapping, confidence: 0.5 };
}

/** Header detection first, content inference second. Never throws: an unreadable layout returns confidence 0. */
export function detectMapping(
  rows: string[][],
  dayFirst = true,
): MappingResult {
  const warnings: string[] = [];
  const header = findHeaderRow(rows);
  if (header) {
    if (header.mapping.narration === undefined)
      warnings.push("NO_NARRATION_COLUMN");
    if (header.mapping.balance === undefined)
      warnings.push("NO_BALANCE_COLUMN");
    const conf =
      0.6 +
      0.1 * Number(header.mapping.narration !== undefined) +
      0.2 * Number(header.mapping.balance !== undefined) +
      0.1 *
        Number(
          header.mapping.debit !== undefined ||
            header.mapping.credit !== undefined ||
            header.mapping.drCr !== undefined,
        );
    return {
      headerRow: header.headerRow,
      headers: header.headers,
      mapping: header.mapping,
      method: "HEADER",
      confidence: Math.min(1, conf),
      warnings,
    };
  }
  const guess = inferMappingFromContent(rows, dayFirst);
  if (guess) {
    warnings.push("COLUMNS_GUESSED_FROM_CONTENT");
    return {
      headerRow: -1,
      headers: [],
      mapping: guess.mapping,
      method: "CONTENT",
      confidence: guess.confidence,
      warnings,
    };
  }
  return {
    headerRow: -1,
    headers: [],
    mapping: {},
    method: "CONTENT",
    confidence: 0,
    warnings: ["COLUMNS_NOT_RECOGNISED"],
  };
}

// ─── ROWS → LINES ───────────────────────────────────────────────────────────

const OPENING_RE =
  /\b(opening\s*bal(ance)?|balance\s*b\s*\/\s*f|brought\s*forward)\b/i;
const CLOSING_RE =
  /\b(closing\s*bal(ance)?|balance\s*c\s*\/\s*f|carried\s*forward)\b/i;

function datedBalanceHint(
  row: string[],
  mapping: ColumnMapping,
): "opening" | "closing" | null {
  const { narration, balance, debit, credit, amount } = mapping;
  if (
    narration === undefined ||
    balance === undefined ||
    !parseMoney(row[balance])
  )
    return null;
  if (
    [debit, credit, amount].some(
      (index) =>
        index !== undefined && index !== balance && parseMoney(row[index]),
    )
  )
    return null;
  const label = (row[narration] ?? "").trim();
  if (
    /^(opening\s*bal(?:ance)?|balance\s*b\s*\/\s*f|brought\s*forward)$/i.test(
      label,
    )
  )
    return "opening";
  if (
    /^(closing\s*bal(?:ance)?|balance\s*c\s*\/\s*f|carried\s*forward)$/i.test(
      label,
    )
  )
    return "closing";
  return null;
}

/** Opening / closing balance in a summary row, including dated rows with only a balance. */
export function scanBalanceHints(
  rows: string[][],
  mapping?: ColumnMapping,
): BalanceHints {
  const hints: BalanceHints = { opening: null, closing: null };
  for (const row of rows) {
    const text = row.join(" ");
    const isOpening = OPENING_RE.test(text);
    const isClosing = CLOSING_RE.test(text);
    if (!isOpening && !isClosing) continue;
    const dated = row.some(
      (c) => parseBankDate(c) !== null && !looksLikeMoney(c),
    );
    const datedKind = dated && mapping ? datedBalanceHint(row, mapping) : null;
    if (dated && !datedKind) continue;
    const amounts =
      datedKind && mapping?.balance !== undefined
        ? [parseMoney(row[mapping.balance])!]
        : row.filter(looksLikeMoney).map((c) => parseMoney(c)!);
    if (amounts.length === 0) continue;
    const t = amounts[amounts.length - 1];
    const signed = t.negative || t.side === "DR" ? t.value.negated() : t.value;
    if (isOpening && hints.opening === null) hints.opening = money2(signed);
    if (isClosing) hints.closing = money2(signed); // the last "closing" wins (page footers repeat)
  }
  return hints;
}

const NOISE_ROW_RE =
  /^(page\s*\d|statement\s*(of|period|summary)|account\s*(no|number|statement)|customer|branch|ifsc|micr|total\b|grand\s*total|opening\s*bal|closing\s*bal|\*+|end\s*of|this\s*is\s*a\s*computer|registered\s*office|generated\s*on|toll\s*free)/i;

export interface NormalizeResult {
  lines: ParsedLine[];
  skipped: { row: number; reason: string }[];
  dayFirst: boolean;
}

/** Applies a column mapping to the rows below the header and produces ordered, direction-resolved lines. */
export function rowsToLines(
  rows: string[][],
  headerRow: number,
  mapping: ColumnMapping,
  opts: { dayFirst?: boolean; opening?: string | null; signed?: boolean } = {},
): NormalizeResult {
  const cell = (r: string[], idx: number | undefined) =>
    idx === undefined ? "" : (r[idx] ?? "").trim();
  const dateSamples =
    mapping.date === undefined
      ? []
      : rows
          .slice(headerRow + 1, headerRow + 400)
          .map((r) => cell(r, mapping.date));
  const dayFirst = opts.dayFirst ?? detectDayFirst(dateSamples);

  type Pending = ParsedLine & {
    _amount?: Decimal;
    _unknownDir?: boolean;
    _row: number;
  };
  const out: Pending[] = [];
  const skipped: { row: number; reason: string }[] = [];

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c.trim())) continue;
    // Repeated header row (multi-page exports)
    if (findHeaderRow([r])) {
      skipped.push({ row: i, reason: "REPEATED_HEADER" });
      continue;
    }

    const txnDate = parseBankDate(cell(r, mapping.date), dayFirst);
    if (!txnDate) {
      // Narration that wraps onto a second row has no date and no amount: glue it to the line above
      const narr = cell(r, mapping.narration);
      const hasAmount = [
        mapping.debit,
        mapping.credit,
        mapping.amount,
        mapping.balance,
      ].some((c) => parseMoney(cell(r, c)) !== null);
      if (
        !cell(r, mapping.date) &&
        out.length > 0 &&
        narr &&
        !hasAmount &&
        !NOISE_ROW_RE.test(narr)
      ) {
        out[out.length - 1].narration =
          `${out[out.length - 1].narration} ${narr}`.trim();
      } else {
        skipped.push({ row: i, reason: "NO_DATE" });
      }
      continue;
    }

    if (datedBalanceHint(r, mapping)) continue;

    let debit = D(0);
    let credit = D(0);
    let unknownDir = false;
    let amount: Decimal | undefined;
    let confidence = 1;
    const flags: string[] = [];
    let balanceSide: "DR" | "CR" | null = null;

    if (mapping.debit !== undefined || mapping.credit !== undefined) {
      const d = parseMoney(cell(r, mapping.debit));
      const c = parseMoney(cell(r, mapping.credit));
      if (d) debit = d.value;
      if (c) credit = c.value;
      if (!debit.isZero() && !credit.isZero()) {
        flags.push("BOTH_SIDES");
        confidence = 0.5;
      }
    } else if (mapping.amount !== undefined) {
      const a = parseMoney(cell(r, mapping.amount));
      if (a) {
        amount = a.value;
        const side =
          parseSide(cell(r, mapping.drCr)) ??
          a.side ??
          (a.negative ? "DR" : null);
        if (side === "DR") debit = a.value;
        else if (side === "CR" || opts.signed) credit = a.value;
        else unknownDir = true;
      }
    }
    if (debit.isZero() && credit.isZero() && !unknownDir) {
      skipped.push({ row: i, reason: "NO_AMOUNT" });
      continue;
    }

    const bal = parseMoney(cell(r, mapping.balance));
    if (bal) balanceSide = bal.side;
    const balance = bal
      ? money2(
          bal.negative || balanceSide === "DR"
            ? bal.value.negated()
            : bal.value,
        )
      : null;

    out.push({
      lineNo: 0,
      txnDate,
      valueDate: parseBankDate(cell(r, mapping.valueDate), dayFirst),
      narration: cell(r, mapping.narration),
      reference: cell(r, mapping.reference) || null,
      debit: money2(debit),
      credit: money2(credit),
      balance,
      confidence,
      flags,
      _amount: amount,
      _unknownDir: unknownDir,
      _row: i,
    });
  }

  const ordered = orientLines(out);
  resolveUnknownDirections(ordered as Pending[], opts.opening ?? null);
  const lines: ParsedLine[] = ordered.map((l, idx) => {
    const { _amount, _unknownDir, _row, ...rest } = l as Pending;
    void _amount;
    void _unknownDir;
    void _row;
    return { ...rest, lineNo: idx + 1 };
  });
  return { lines, skipped, dayFirst };
}

/**
 * Exports list newest-first or oldest-first. Chooses the order whose running balances chain correctly; with no
 * balances it falls back to the dates (ascending). Same-day order is preserved from the file.
 */
export function orientLines<T extends ParsedLine>(lines: T[]): T[] {
  if (lines.length < 2) return lines;
  const withBal = lines.filter((l) => l.balance !== null).length;
  const reversed = [...lines].reverse();
  if (withBal >= 2) {
    const fwd = chainBreaks(lines);
    const rev = chainBreaks(reversed);
    if (rev < fwd) return reversed;
    if (fwd < rev) return lines;
  }
  return lines[0].txnDate > lines[lines.length - 1].txnDate ? reversed : lines;
}

function chainBreaks(lines: ParsedLine[]): number {
  let breaks = 0;
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i - 1].balance;
    const c = lines[i].balance;
    if (p === null || c === null) continue;
    if (D(p).plus(lines[i].credit).minus(lines[i].debit).minus(c).abs().gt(TOL))
      breaks++;
  }
  return breaks;
}

/**
 * A single Amount column with no Dr/Cr marker: the running balance tells the direction (balance went up → credit).
 * Only if there is no balance either does it fall back to narration keywords, and then it says so.
 */
function resolveUnknownDirections(
  lines: Array<ParsedLine & { _amount?: Decimal; _unknownDir?: boolean }>,
  opening: string | null,
): void {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l._unknownDir || !l._amount) continue;
    const amt = l._amount;
    let prev: Decimal | null = null;
    if (i > 0 && lines[i - 1].balance !== null) prev = D(lines[i - 1].balance!);
    else if (i === 0 && opening !== null) prev = D(opening);
    let dir: "DR" | "CR" | null = null;
    if (prev !== null && l.balance !== null) {
      const delta = D(l.balance).minus(prev);
      if (delta.minus(amt).abs().lte(TOL)) dir = "CR";
      else if (delta.plus(amt).abs().lte(TOL)) dir = "DR";
    } else if (
      l.balance !== null &&
      i + 1 < lines.length &&
      lines[i + 1].balance !== null
    ) {
      // First line without an opening balance: infer from the NEXT line's balance step is not possible; leave to keywords
    }
    if (dir === null) {
      if (/^(by[-/ ]|by\b)/i.test(l.narration)) {
        dir = "CR";
        l.confidence = Math.min(l.confidence, 0.85);
      } else if (/^(to[-/ ]|to\b)/i.test(l.narration)) {
        dir = "DR";
        l.confidence = Math.min(l.confidence, 0.85);
      } else {
        dir =
          /\b(cr|credit|deposit|received|rcvd|salary|interest|int\.?\s*pd|refund|reversal|neft\s*cr|imps\s*cr|by\s*[-/]?\s*(cash|transfer|clg))\b/i.test(
            l.narration,
          )
            ? "CR"
            : "DR";
        l.flags.push("DIRECTION_GUESSED");
        l.confidence = Math.min(l.confidence, 0.4);
      }
    } else {
      l.confidence = Math.min(l.confidence, 0.9);
    }
    if (dir === "DR") {
      l.debit = money2(amt);
      l.credit = "0.00";
    } else {
      l.credit = money2(amt);
      l.debit = "0.00";
    }
    l._unknownDir = false;
  }
}
export function verifyBalanceChain(
  lines: ParsedLine[],
  hints: BalanceHints = { opening: null, closing: null },
): BalanceCheck {
  const totalDebit = lines.reduce((a, l) => a.plus(l.debit), D(0));
  const totalCredit = lines.reduce((a, l) => a.plus(l.credit), D(0));
  const withBal = lines.filter((l) => l.balance !== null);
  const base = {
    totalDebit: money2(totalDebit),
    totalCredit: money2(totalCredit),
    breaks: [] as BalanceCheck["breaks"],
  };

  if (lines.length === 0) {
    return {
      ...base,
      status: "UNVERIFIABLE",
      message: "No transactions were read.",
      checked: 0,
      opening: hints.opening,
      closing: hints.closing,
      computedClosing: null,
    };
  }

  // Opening: stated, else derived from the first line that has a balance
  let opening: Decimal | null =
    hints.opening !== null ? D(hints.opening) : null;
  if (opening === null && lines[0].balance !== null)
    opening = D(lines[0].balance).minus(lines[0].credit).plus(lines[0].debit);
  const closingStated = hints.closing !== null ? D(hints.closing) : null;
  const lastBal = withBal.length
    ? D(withBal[withBal.length - 1].balance!)
    : null;
  const closing = closingStated ?? lastBal;
  const computedClosing =
    opening !== null ? opening.plus(totalCredit).minus(totalDebit) : null;

  const breaks: BalanceCheck["breaks"] = [];
  let prev: Decimal | null = opening;
  let checked = 0;
  for (const l of lines) {
    if (l.balance === null) {
      if (prev !== null) prev = prev.plus(l.credit).minus(l.debit);
      continue;
    }
    const actual = D(l.balance);
    if (prev !== null) {
      const expected = prev.plus(l.credit).minus(l.debit);
      checked++;
      if (expected.minus(actual).abs().gt(TOL))
        breaks.push({
          lineNo: l.lineNo,
          expected: money2(expected),
          actual: money2(actual),
        });
    }
    prev = actual; // resync so one bad line does not cascade into hundreds of breaks
  }

  // Too few running balances to verify line by line: fall back to opening + movement = closing when both are known
  if (withBal.length < Math.max(2, Math.ceil(lines.length * 0.5))) {
    if (breaks.length)
      return {
        ...base,
        status: "FAIL",
        checked,
        breaks,
        opening: hints.opening,
        closing: hints.closing,
        computedClosing: null,
        message: "Balance mismatch at line " + breaks[0].lineNo,
      };
    if (
      opening !== null &&
      closingStated !== null &&
      computedClosing !== null
    ) {
      const ok =
        computedClosing.minus(closingStated).abs().lte(TOL) &&
        breaks.length === 0;
      return {
        ...base,
        status: ok ? "PASS" : "FAIL",
        checked,
        opening: money2(opening),
        closing: money2(closingStated),
        computedClosing: money2(computedClosing),
        message: ok
          ? `Opening balance + credits − debits equals the closing balance${checked > 0 ? ` (${checked} checkpoint(s) verified)` : ""}.`
          : `Opening ${money2(opening)} + credits − debits = ${money2(computedClosing)}, but the statement closes at ${money2(closingStated)}.`,
      };
    }
    return {
      ...base,
      status: "UNVERIFIABLE",
      checked,
      opening: opening !== null ? money2(opening) : null,
      closing: closing !== null ? money2(closing) : null,
      computedClosing:
        computedClosing !== null ? money2(computedClosing) : null,
      message:
        "This statement has no running balance, so it cannot be proven correct automatically. Review the totals before importing.",
    };
  }

  let closingOk = true;
  if (closingStated !== null && lastBal !== null)
    closingOk = closingStated.minus(lastBal).abs().lte(TOL);

  const pass = breaks.length === 0 && closingOk;
  let message: string;
  if (pass)
    message = `Every running balance follows from the one before (${checked} checked). The statement agrees with itself.`;
  else if (breaks.length > 0)
    message = `${breaks.length} line(s) do not follow from the previous balance — a row was misread, missing or duplicated. First problem: line ${breaks[0].lineNo}.`;
  else
    message = `The last running balance ${money2(lastBal!)} differs from the stated closing balance ${money2(closingStated!)}.`;

  return {
    ...base,
    status: pass ? "PASS" : "FAIL",
    message,
    checked,
    breaks: breaks.slice(0, 20),
    opening: opening !== null ? money2(opening) : null,
    closing: closing !== null ? money2(closing) : null,
    computedClosing: computedClosing !== null ? money2(computedClosing) : null,
  };
}
