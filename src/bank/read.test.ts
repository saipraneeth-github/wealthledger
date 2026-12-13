import { test, expect } from "vitest";
import { pdfTable } from "./read";
import { detectMapping, rowsToLines, verifyBalanceChain } from "./engine";

test("PDF row clustering excludes repeated totals while preserving wrapped text", () => {
  const cell = (text: string, x: number, y: number, w = 30) => ({
    x,
    y,
    w,
    text,
  });
  const header = ["Date", "Description", "Debit", "Credit", "Balance"].map(
    (s, i) => cell(s, 100 * i, 600),
  );
  const data = pdfTable([
    [
      ...header,
      cell("01-04-2026", 2, 550),
      cell("UPI", 100, 549),
      cell("25.00", 210, 551, 20),
      cell("75.00", 400, 550),
      cell("01-04-2026", 0, 500),
      cell("Balance C/F", 100, 500),
      cell("25.00", 200, 500),
    ],
    [
      ...header,
      cell("01-04-2026", 0, 575),
      cell("Balance B/F", 100, 575),
      cell("sample", 100, 555),
      cell("02-04-2026", 0, 505),
      cell("IMPS", 100, 505),
      cell("30.00", 300, 506),
      cell("105.00", 400, 505),
    ],
  ]);
  const detected = detectMapping(data);
  const { lines } = rowsToLines(data, detected.headerRow, detected.mapping);
  expect(lines).toHaveLength(2);
  expect(lines[0].narration).toBe("UPI sample");
  expect(verifyBalanceChain(lines).status).toBe("PASS");
});
test("partial checks identify a mismatch between printed checkpoints", () => {
  const data = [
    ["Date", "Description", "Debit", "Balance"],
    ...Array.from({ length: 6 }, (_, i) => [
      "0" + (i + 1) + "/05/2026",
      "Test",
      "1",
      i === 0 ? "100" : i === 5 ? "96" : "",
    ]),
  ];
  const { mapping } = detectMapping(data);
  const { lines } = rowsToLines(data, 0, mapping);
  expect(verifyBalanceChain(lines).status).toBe("FAIL");
});
