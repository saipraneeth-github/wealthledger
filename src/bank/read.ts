import { classifyHeader, parseBankDate, findHeaderRow } from "./engine";
import Papa from "papaparse";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

type Item = { x: number; y: number; w: number; text: string };
export type PasswordRequest = (
  retry: boolean,
  submit: (password: string | null) => void,
) => void;

function groupRows(items: Item[]) {
  const rows: Item[][] = [];
  for (const item of items.sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) <= 2.4) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

export function pdfTable(pages: Item[][]) {
  let headers: Item[] = [];
  const result: string[][] = [];
  for (const page of pages) {
    const rows = groupRows(page);
    const index = rows.findIndex((row) =>
      findHeaderRow([row.map((c) => c.text)]),
    );
    if (index >= 0) {
      headers = [];
      for (const c of rows[index]) {
        const prev = headers.at(-1);
        if (
          prev &&
          c.x - prev.x - prev.w < 5 &&
          /^(txn|value|transaction|trans|posting|ref|chq|closing|running|withdrawal|deposit|debit|credit)$/i.test(
            prev.text,
          ) &&
          /^(date|dt|no\.?|balance|amount|amt\.?)$/i.test(c.text)
        ) {
          prev.text += " " + c.text;
          prev.w = c.x + c.w - prev.x;
        } else headers.push({ ...c });
      }
      if (!result.length) result.push(headers.map((h) => h.text));
    }
    if (!headers.length) continue;
    const fields = headers.map((h) => classifyHeader(h.text));
    const date = fields.indexOf("date"),
      desc = fields.indexOf("narration");
    for (const row of rows.slice(index + 1)) {
      const cells: string[] = Array(headers.length).fill("");
      for (const c of row) {
        let best = 0,
          distance = Infinity;
        headers.forEach((h, i) => {
          const numeric = ["debit", "credit", "balance", "amount"].includes(
            fields[i] ?? "",
          );
          const d = numeric
            ? Math.abs(c.x + c.w - h.x - h.w)
            : Math.abs(c.x - h.x);
          if (d < distance) {
            best = i;
            distance = d;
          }
        });
        cells[best] = (cells[best] + " " + c.text).trim();
      }
      // Page carry totals can have a transaction date and both money columns.
      // Keep the preceding transaction active for narration wrapping onto the next page.
      if (/^balance\s*[bc]\s*\/\s*f\b/i.test(cells[desc])) continue;
      if (parseBankDate(cells[date])) result.push(cells);
      else if (
        result.length > 1 &&
        !cells[date] &&
        cells[desc] &&
        row.length <= 3 &&
        !/^(total|page |closing balance|opening balance)/i.test(cells[desc])
      ) {
        result.at(-1)![desc] += " " + cells[desc];
      } else if (cells[date] && /\d[./-]\w+[./-]\d/.test(cells[date]))
        result.push(cells);
    }
  }
  if (!result.length) {
    // Headerless statements use stable date and amount positions as column anchors.
    const rows = pages
      .flatMap(groupRows)
      .filter((r) => parseBankDate(r[0]?.text));
    const template = rows.sort((a, b) => b.length - a.length)[0];
    if (!template) throw new Error("No table");
    return pages
      .flatMap(groupRows)
      .filter((r) => parseBankDate(r[0]?.text))
      .map((row) => {
        const cells: string[] = Array(template.length).fill("");
        for (const c of row) {
          const i = template.reduce(
            (best, h, j) =>
              Math.abs(h.x - c.x) < Math.abs(template[best].x - c.x) ? j : best,
            0,
          );
          cells[i] = (cells[i] + " " + c.text).trim();
        }
        return cells;
      });
  }
  return result;
}

export async function readFile(file: File, ask: PasswordRequest) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error("size");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv") {
    const parsed = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    if (parsed.errors.some((e) => e.type === "Quotes")) throw Error("csv");
    return parsed.data;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  if (ext === "xlsx" && data[0] === 80 && data[1] === 75) {
    const x = await import("xlsx");
    const book = x.read(data, {
      type: "array",
      cellDates: true,
      dateNF: "yyyy-mm-dd",
      sheets: 0,
      cellHTML: false,
    });
    const sheet = book.Sheets[book.SheetNames[0]];
    const range = x.utils.decode_range(sheet["!ref"] ?? "A1");
    if (range.e.c > 255 || range.e.r > 50000) throw Error("range");
    // Read dates from the underlying cell to avoid localised display formats
    // reversing the month and day. Preserve formatted non-date cells.
    for (const [address, cell] of Object.entries(sheet)) {
      if (
        !address.startsWith("!") &&
        cell.t === "d" &&
        cell.v instanceof Date
      ) {
        const d = cell.v;
        cell.w = [
          d.getFullYear(),
          String(d.getMonth() + 1).padStart(2, "0"),
          String(d.getDate()).padStart(2, "0"),
        ].join("-");
      }
    }
    return x.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
      blankrows: false,
    });
  }
  if (ext !== "pdf" || new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-")
    throw Error("format");
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = worker;
  const task = pdf.getDocument({ data, isEvalSupported: false, verbosity: 0 });
  task.onPassword = (update: (value: string | Error) => void, reason: number) =>
    ask(reason === pdf.PasswordResponses.INCORRECT_PASSWORD, (p) =>
      update(p ?? new Error("cancelled")),
    );
  try {
    const doc = await task.promise;
    if (doc.numPages > 300) throw Error("pages");
    const pages: Item[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const items: Item[] = [];
      for (const c of (await page.getTextContent()).items) {
        if ("str" in c && c.str.trim())
          items.push({
            x: c.transform[4],
            y: c.transform[5],
            w: c.width,
            text: c.str.trim(),
          });
      }
      pages.push(items);
      page.cleanup();
    }
    return pdfTable(pages);
  } finally {
    await task.destroy();
  }
}
