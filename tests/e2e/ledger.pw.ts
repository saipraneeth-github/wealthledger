import { test, expect, type Page } from "./demo";
import { editSaved } from "./history";
import { readFile } from "node:fs/promises";
import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const link = (p: Page, name: string) =>
  (name === "Data & sync"
    ? p
    : p.getByRole("navigation", { name: "Main" })
  ).getByRole("link", { name, exact: true });
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true });
async function account(p: Page) {
  await p.goto("/#accounts");
  await button(p, "Add account").click();
  await field(p, "Account name").fill("Sample");
  await button(p, "Save account").click();
  await expect(button(p, "Edit Sample")).toBeVisible();
  await link(p, "Transactions").click();
}
async function offline(p: Page) {
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload();
}
async function statement(
  p: Page,
  name: string,
  mimeType: string,
  buffer: Buffer,
) {
  await button(p, "Import statement").click();
  await p.locator("input[type=file]").setInputFiles({ name, mimeType, buffer });
}
async function download(p: Page, name: string) {
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    button(p, name).click(),
  ]);
  return readFile(await file.path());
}
async function protectedPDF(
  day: string,
  password = "fixture-only",
  multi = false,
) {
  const doc = new PDFDocument({
    userPassword: password,
    compress: false,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.fontSize(10);
  const rows = [
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [day + "-04-2026", "NEFT/Fund", "100.00", "", "200.00"],
    ["30-04-2026", "UPI/Test", "", "50.00", "250.00"],
  ];
  function draw(lines: string[][]) {
    lines.forEach((row, i) =>
      row.forEach((value, j) =>
        doc.text(value, [40, 160, 320, 400, 480][j], 100 + i * 24, {
          lineBreak: false,
        }),
      ),
    );
  }
  if (multi) {
    draw([rows[0], rows[1], ["", "UPI/wrapped"]]);
    doc.addPage();
    draw([rows[0], ["", "continued"], rows[2]]);
  } else draw(rows);
  doc.end();
  return done;
}
test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => {
    throw e;
  });
});
test("monthly plan persists offline and every screen fits", async ({
  page: p,
}) => {
  await p.goto("/");
  await field(p, "Expected monthly income").fill("100000");
  await field(p, "Rent & housing").fill("24000");
  await button(p, "Annual & quarterly").click();
  await field(p, "Insurance premiums").fill("12000");
  await expect(p.getByText("Saved on device")).toBeAttached();
  await offline(p);
  await expect(p.locator(".summary")).toContainText("₹75,000");
  for (const [section, heading] of [
    ["Dashboard", "Financial dashboard"],
    ["Accounts", "Accounts"],
    ["Portfolio", "Investment portfolio"],
    ["Transactions", "Bank transactions"],
    ["Data & sync", "Data & sync"],
    ["Blueprint", "Financial blueprint"],
  ]) {
    await link(p, section).click();
    await expect(
      p.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    expect(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBe(true);
  }
});
test("CSV to remembered investment, duplicate guard, portfolio and Excel", async ({
  page: p,
}) => {
  await p.clock.setFixedTime(new Date("2026-04-20T12:00:00Z"));
  await p.goto("/");
  await field(p, "Groceries").fill("1000");
  await account(p);
  const csv = Buffer.from(
    "Date,Narration,Debit,Credit\n01-04-2026,UPI/Fund/1,400,\n02-04-2026,UPI/Fund/2,500,",
  );
  async function upload() {
    await statement(p, "demo.csv", "text/csv", csv);
    await p.getByRole("checkbox", { name: /I checked/ }).check();
    await button(p, "Import transactions").click();
  }
  await upload();
  await expect(p.getByText(/2 imported/)).toBeVisible();
  const row = p.getByRole("article").first();
  await row
    .getByRole("combobox", { name: "Bucket" })
    .selectOption("investment");
  await row.getByLabel("Category").fill("Fund");
  await row.getByLabel("Link holding").selectOption("new");
  await row.getByLabel("Holding name").fill("Index fund");
  await row.getByLabel("Remember rule").check();
  await row.getByLabel("Keyword or /regex/").fill("Fund");
  await row.getByRole("button", { name: "Verify" }).click();
  await expect(p.getByText(/1 other transactions tagged/)).toBeVisible();
  await upload();
  await expect(p.getByText(/2 duplicates skipped/)).toBeVisible();
  await link(p, "Portfolio").click();
  await button(p, "Refresh market values").click();
  await field(p, "Index fund").fill("1100");
  await button(p, "Save values").click();
  await expect(p.getByText(/Market values saved/)).toBeVisible();
  await expect(p.locator(".kpis")).toContainText("+₹200");
  const book = XLSX.read(await download(p, "Export Excel"), { type: "buffer" });
  expect(book.SheetNames).toEqual([
    "Summary",
    "All_Transactions",
    "Plan_vs_Actual",
    "Investments",
  ]);
  expect(XLSX.utils.sheet_to_json(book.Sheets.All_Transactions)).toHaveLength(
    2,
  );
  expect(book.Sheets.Investments.C2.v).toBe(900);
  expect(book.Sheets.Investments.D2.v).toBe(1100);
  await expect(p.locator(".allocation strong")).toHaveText(/100(?:\.0+)?%/);
  await expect(p.locator(".recharts-pie-sector")).toHaveCount(1);
  await p.locator(".recharts-area-dot").last().hover({ force: true });
  await expect(p.locator(".recharts-tooltip-wrapper:visible")).toContainText(
    "₹1,100",
  );
  await link(p, "Transactions").click();
  const correction = p.getByRole("article").filter({ hasText: "UPI/Fund/1" });
  await correction.getByLabel("Bucket").selectOption("expense");
  await correction.getByLabel("Category").fill("Groceries");
  await correction.getByRole("button", { name: /Verify|Save changes/ }).click();
  await expect(correction).toHaveCount(0);
  await editSaved(p, "Groceries", "Fund/1");
  await correction.getByRole("button", { name: "Save changes" }).click();
  await link(p, "Portfolio").click();
  const corrected = XLSX.read(await download(p, "Export Excel"), {
    type: "buffer",
  });
  expect(corrected.Sheets.Investments.C2.v).toBe(500);
  expect(
    XLSX.utils.sheet_to_json(corrected.Sheets.All_Transactions),
  ).toHaveLength(2);
  await link(p, "Dashboard").click();
  const cash = p
    .locator("section")
    .filter({ has: p.getByRole("heading", { name: "Cash flow", exact: true }) })
    .last();
  await cash.locator(".recharts-bar-rectangle").last().hover({ force: true });
  await expect(cash.locator(".recharts-tooltip-wrapper")).toContainText("₹500");
  await cash.locator("summary").click();
  await expect(cash.locator("tbody tr").last().locator("td")).toHaveText([
    "2026-04",
    "₹0",
    "₹400",
    "₹500",
    "₹1,100",
    "₹200",
  ]);
  const spend = p
    .locator("section")
    .filter({ has: p.getByRole("heading", { name: "Spending by category" }) })
    .last();
  await spend.locator(".recharts-bar-rectangle").last().hover({ force: true });
  await expect(spend.locator(".recharts-tooltip-wrapper")).toContainText(
    "₹400",
  );
  await expect(spend.locator(".recharts-tooltip-wrapper")).toContainText(
    "₹1,000",
  );
  await button(p, "Previous month").click();
  await expect(
    cash.locator("tbody tr").last().locator("td").first(),
  ).toHaveText("2026-03");
});
test("invalid JSON is rejected, valid backup requires confirmation", async ({
  page: p,
}) => {
  await p.goto("/");
  await field(p, "Expected monthly income").fill("82000");
  await link(p, "Data & sync").click();
  const backup = await download(p, "Back up JSON");
  const upload = (buffer: Buffer) =>
    p.locator("input[type=file]").setInputFiles({
      name: "demo.json",
      mimeType: "application/json",
      buffer,
    });
  await link(p, "Blueprint").click();
  await field(p, "Expected monthly income").fill("100");
  await link(p, "Data & sync").click();
  await upload(Buffer.from("{}"));
  await expect(p.getByRole("alert")).toBeVisible();
  await expect(button(p, "Replace local data")).toHaveCount(0);
  await upload(backup);
  await button(p, "Replace local data").click();
  await expect(p.getByText("Backup restored.")).toBeVisible();
  await link(p, "Blueprint").click();
  await expect(field(p, "Expected monthly income")).toHaveValue("82000");
});
test("protected PDF, locker reuse, automatic relock and backup exclusion", async ({
  page: p,
}) => {
  // Includes multiple encrypted PDFs, passphrase checks and a backup download.
  test.setTimeout(120_000);
  await account(p);
  await offline(p);
  await statement(p, "first.pdf", "application/pdf", await protectedPDF("01"));
  await button(p, "Set up locker to save passwords").click();
  await field(p, "Master passphrase").fill("synthetic master");
  await field(p, "Confirm passphrase").fill("synthetic master");
  await button(p, "Create locker").click();
  await expect(p.getByRole("dialog", { name: "Password locker" })).toBeHidden();
  await field(p, "PDF password").fill("incorrect");
  await button(p, "Unlock").click();
  await expect(p.getByText("Incorrect password. Try again.")).toBeVisible();
  await field(p, "PDF password").fill("fixture-only");
  await p.getByRole("checkbox", { name: /Save in encrypted/ }).check();
  await button(p, "Unlock").click();
  await expect(p.getByText(/Password saved in/)).toBeVisible();
  await button(p, "Cancel").click();
  const second = await protectedPDF("02");
  await statement(p, "next.pdf", "application/pdf", second);
  await expect(p.getByText(/PDF unlocked with a saved password/)).toBeVisible();
  await expect(p.getByText("2 transactions", { exact: true })).toBeVisible();
  await p.reload();
  await statement(p, "next.pdf", "application/pdf", second);
  await expect(field(p, "Master passphrase")).toBeVisible();
  await field(p, "Master passphrase").fill("incorrect master");
  await button(p, "Unlock locker").click();
  await expect(p.getByText(/Unable to unlock/)).toBeVisible();
  await button(p, "Use PDF password instead").click();
  await p.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await button(p, "Cancel").click();
  await expect(p.getByRole("article")).toHaveCount(0);
  await statement(p, "next.pdf", "application/pdf", second);
  await field(p, "Master passphrase").fill("synthetic master");
  await button(p, "Unlock locker").click();
  await expect(p.getByText(/PDF unlocked with a saved password/)).toBeVisible();
  await button(p, "Cancel").click();
  await link(p, "Accounts").click();
  await button(p, "Add account").click();
  await field(p, "Account name").fill("Separate");
  await button(p, "Save account").click();
  await link(p, "Transactions").click();
  const choose = p.getByRole("combobox", { name: "Account", exact: true });
  await choose.selectOption({ label: "Separate" });
  await statement(p, "next.pdf", "application/pdf", second);
  await expect(field(p, "PDF password")).toBeVisible();
  await p.keyboard.press("Escape");
  await button(p, "Cancel").click();
  await statement(
    p,
    "separate.pdf",
    "application/pdf",
    await protectedPDF("03", "different-password"),
  );
  await field(p, "PDF password").fill("different-password");
  await p.getByRole("checkbox", { name: /Save in encrypted/ }).check();
  await button(p, "Unlock").click();
  await expect(p.getByText(/Password saved in/)).toBeVisible();
  await button(p, "Cancel").click();
  await choose.selectOption({ label: "Sample" });
  await statement(p, "next.pdf", "application/pdf", second);
  await expect(p.getByText(/PDF unlocked with a saved password/)).toBeVisible();
  await link(p, "Data & sync").click();
  const json = (await download(p, "Back up JSON")).toString();
  expect(json).not.toMatch(
    /fixture-only|different-password|synthetic master|locker/i,
  );
});

test("M01 reopen offline in a new tab with plan and bank data", async ({
  page: p,
  context,
}) => {
  await p.goto("/");
  const manifest = await p.evaluate(
    async () =>
      await (
        await fetch(
          document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href,
        )
      ).json(),
  );
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  await field(p, "Expected monthly income").fill("60000");
  await account(p);
  await statement(
    p,
    "offline.csv",
    "text/csv",
    Buffer.from("Date,Narration,Debit,Credit\n02-04-2026,UPI/Offline,42,"),
  );
  await p.getByRole("checkbox", { name: /I checked/ }).check();
  await button(p, "Import transactions").click();
  await expect(p.getByRole("article")).toContainText("UPI/Offline");
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  const url = new URL(manifest.start_url, p.url()).href;
  const next = await context.newPage();
  await p.close();
  await context.setOffline(true);
  await next.goto(url);
  await button(next, "Open demo workspace").click();
  await link(next, "Blueprint").click();
  await expect(field(next, "Expected monthly income")).toHaveValue("60000");
  await link(next, "Transactions").click();
  await expect(next.getByRole("article")).toContainText("UPI/Offline");
  await expect(next.getByRole("article")).toContainText("₹42");
});
test("M04 multi-page encrypted drop with repeated headers and wrapped UPI", async ({
  page: p,
}) => {
  await account(p);
  await button(p, "Import statement").click();
  const dataTransfer = await p.evaluateHandle(
    (bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(bytes)], "wrapped.pdf", {
          type: "application/pdf",
        }),
      );
      return transfer;
    },
    Array.from(await protectedPDF("01", "fixture-only", true)),
  );
  await p.locator(".drop").dispatchEvent("drop", { dataTransfer });
  await field(p, "PDF password").fill("fixture-only");
  await button(p, "Unlock").click();
  const rows = p.locator("table:visible tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("td").nth(2)).toHaveText(
    "NEFT/Fund UPI/wrapped continued",
  );
  await expect(rows.last().locator("td").nth(2)).toHaveText("UPI/Test");
  for (const [index, date, debit, credit, balance] of [
    [0, "2026-04-01", 100, 0, 200],
    [1, "2026-04-30", 0, 50, 250],
  ] as const) {
    const cells = await rows.nth(index).locator("td").allTextContents();
    expect(cells[1]).toBe(date);
    expect(cells.slice(3).map(Number)).toEqual([debit, credit, balance]);
  }
  await expect(p.locator(".figures")).toContainText("Debit ₹100");
  await expect(p.locator(".figures")).toContainText("Credit ₹50");
});
test("M07 keyboard dialogs at normal and doubled zoom", async ({ page: p }) => {
  await account(p);
  for (const zoom of [1, 2]) {
    await link(p, "Accounts").click();
    await p.evaluate(
      (z) => (document.documentElement.style.zoom = String(z)),
      zoom,
    );
    const add = button(p, "Add account");
    await add.press("Enter");
    const modal = p.getByRole("dialog");
    await expect(modal).toBeVisible();
    for (const key of ["Tab", "Shift+Tab"]) {
      await p.keyboard.press(key);
      await expect(modal.locator(":focus-visible")).toBeInViewport();
    }
    await p.keyboard.press("Escape");
    await expect(add).toBeFocused();
    const transactions = link(p, "Transactions");
    await expect(transactions).toBeInViewport();
    if (zoom === 2 && p.viewportSize()!.width === 360) {
      await expect(transactions.locator("span")).toBeHidden();
      const heading = p.getByRole("heading", {
        name: "Accounts (1)",
        exact: true,
      });
      const titleBounds = await heading.boundingBox();
      const addBounds = await add.boundingBox();
      expect(addBounds!.y).toBeGreaterThanOrEqual(
        titleBounds!.y + titleBounds!.height - 1,
      );
    }
    await transactions.press("Enter");
    await button(p, "Import statement").press("Enter");
    const file = p.locator("input[type=file]");
    await expect(file).toBeFocused();
    await file.setInputFiles({
      name: "keyboard.pdf",
      mimeType: "application/pdf",
      buffer: await protectedPDF("01"),
    });
    await expect(modal).toBeVisible();
    await p.keyboard.press("Tab");
    await expect(modal.locator(":focus-visible")).toBeInViewport();
    await p.keyboard.press("Shift+Tab");
    await p.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(file).toBeFocused();
    await button(p, "Cancel").press("Enter");
  }
});
