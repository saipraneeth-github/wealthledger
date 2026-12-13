import { test, expect, type Page } from "@playwright/test";
import { editSaved, pane } from "./history";
import * as XLSX from "xlsx";
const b = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const go = (p: Page, name: string) =>
  p
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name, exact: true })
    .click();
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true });
const row = (p: Page, raw: string) =>
  p.getByRole("article").filter({ hasText: raw });
const confirmNext = (p: Page) => p.once("dialog", (d) => d.accept());
const type = async (p: Page, label: string, value: string) => {
  const input = field(p, label);
  await input.click();
  await input.pressSequentially(value, { delay: 65 });
};
async function add(p: Page, name: string, kind = "bank", balance = "0") {
  await b(p, "Add account").click();
  await field(p, "Account name").fill(name);
  await p.getByRole("combobox", { name: "Account type" }).selectOption(kind);
  await p.getByRole("dialog").getByRole("spinbutton").fill(balance);
  await b(p, "Save account").click();
}
async function start(p: Page) {
  await p.goto("/#accounts");
  await add(p, "Test bank");
  await expect(b(p, "Edit Test bank")).toBeVisible();
  await go(p, "Transactions");
}
async function csv(p: Page, lines: string) {
  await b(p, "Import statement").click();
  await p.locator("input[type=file]").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Date,Description,Debit,Credit\n" + lines),
  });
}
async function commit(p: Page) {
  await expect(b(p, "Import transactions")).toBeDisabled();
  await p.getByRole("checkbox", { name: /I checked/ }).check();
  await b(p, "Import transactions").click();
  await expect(p.getByText(/imported ·/)).toBeVisible();
}

test("Blueprint: quarterly bills, duplicate name, editing, shortfall and cancellation", async ({
  page: p,
}) => {
  await p.goto("/");
  await type(p, "Expected monthly income", "1000");
  await b(p, "Annual & quarterly").click();
  await b(p, "Add category").click();
  await field(p, "Name").fill(" travel ");
  await b(p, "Save category").click();
  await expect(p.getByRole("alert")).toContainText("unique");
  await field(p, "Name").fill("Tuition");
  await p
    .getByRole("combobox", { name: "Frequency" })
    .selectOption("quarterly");
  await field(p, "Quarterly amount (₹)").fill("3600");
  await field(p, "Notes").fill("Paid each term");
  await b(p, "Save category").click();
  await expect(p.locator(".summary")).toContainText("shortfall");
  await expect(p.locator(".summary")).toContainText("₹200");
  await p.getByRole("button", { name: /Tuition/ }).click();
  await expect(field(p, "Notes")).toHaveValue("Paid each term");
  await field(p, "Name").fill("Do not keep");
  await p.keyboard.press("Escape");
  await expect(field(p, "Tuition")).toHaveValue("3600");
  await p.getByRole("button", { name: /Tuition/ }).click();
  confirmNext(p);
  await b(p, "Remove").click();
  await expect(field(p, "Tuition")).toHaveCount(0);
  await b(p, "Investments").click();
  await field(p, "Gold").fill("500");
  await expect(p.locator(".summary")).toContainText("₹500");
});

test("Accounts: signed card debt, wallet, duplicate guard and cancellation", async ({
  page: p,
}) => {
  await p.goto("/#transactions");
  await p.getByRole("link", { name: "Go to accounts" }).click();
  await add(p, "Savings", "bank", "10000.25");
  await add(p, "Pocket", "wallet", "500");
  await add(p, "Visa demo", "credit_card", "2000");
  await expect(p.locator(".banner")).toContainText("₹8,500.25");
  await b(p, "Edit Visa demo").click();
  await expect(p.getByRole("spinbutton")).toHaveValue("2000");
  await field(p, "Account name").fill(" savings ");
  await b(p, "Save account").click();
  await expect(p.getByRole("alert")).toContainText("already in use");
  await field(p, "Account name").fill("Card");
  await b(p, "Save account").click();
  await b(p, "Edit Card").click();
  await b(p, "Remove").click();
  await b(p, "Cancel").click();
  await expect(field(p, "Account name")).toHaveValue("Card");
  await b(p, "Remove").click();
  await b(p, "Confirm removal").click();
  await expect(p.locator(".banner")).toContainText("₹10,500.25");
});

test("Import: malformed PDF, XLSX mapping, signed amounts, preset reload and linked account guard", async ({
  page: p,
}) => {
  await start(p);
  await b(p, "Import statement").click();
  const picker = p.locator("input[type=file]");
  await picker.setInputFiles({
    name: "broken.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a document"),
  });
  await expect(p.getByRole("alert")).toContainText("Could not read");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ["Date", "Description", "Amount"],
      ["03-Apr-26", "UPI/Shop", -90],
      ["04-Apr-26", "IMPS/Wages", 450],
    ]),
    "Statement",
  );
  const file = {
    name: "sample.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
  await picker.setInputFiles(file);
  await p.getByRole("checkbox", { name: /Signed amounts/ }).check();
  await expect(p.locator(".figures")).toContainText("Credit ₹450");
  await expect(p.locator(".figures")).toContainText("Debit ₹90");
  await b(p, "Save preset").click();
  await expect(p.getByText(/Preset saved/)).toBeVisible();
  await p
    .getByRole("combobox", { name: "Description", exact: true })
    .selectOption("0");
  await expect(p.getByRole("alert")).toContainText("Map a date");
  await b(p, "Load preset").click();
  await expect(p.getByText(/Preset applied/)).toBeVisible();
  await commit(p);
  await expect(p.getByRole("article")).toHaveCount(2);
  await go(p, "Accounts");
  await b(p, "Edit Test bank").click();
  await b(p, "Remove").click();
  await b(p, "Confirm removal").click();
  await expect(p.getByRole("alert")).toContainText("has transactions");
});

test("Reconciliation: filters, invalid rule, remember, edit, unverify and future imports", async ({
  page: p,
}) => {
  await start(p);
  await csv(p, "01/03/2026,UPI/SHOP/1,50,\n02/04/2026,UPI/SHOP/2,75,");
  await commit(p);
  const item = row(p, "SHOP/2");
  const verify = item.getByRole("button", { name: "Verify", exact: true });
  await verify.click();
  await expect(item.getByRole("alert")).toContainText("category");
  await item.getByLabel("Category").fill("Groceries");
  await item.getByLabel("Notes").fill("Breakfast");
  await item.getByLabel("Remember rule").check();
  await item.getByLabel("Keyword or /regex/").fill("missing");
  await verify.click();
  await expect(item.getByRole("alert")).toContainText("match");
  await item.getByLabel("Keyword or /regex/").fill("shop");
  await verify.click();
  await expect(row(p, "SHOP/1").getByLabel("Category")).toHaveValue(
    "Groceries",
  );
  await expect(item).toHaveCount(0);
  await pane(p, true);
  await expect(p.locator(".saved-group summary")).toContainText("₹75");
  await p.locator(".saved-group summary").click();
  await p
    .locator(".review-workspace")
    .screenshot({ path: test.info().outputPath("review.png"), scale: "css" });
  await pane(p, false);
  await p.getByRole("searchbox").fill("breakfast");
  await expect(p.getByRole("article")).toHaveCount(0);
  await pane(p, true);
  await expect(p.locator(".saved-group summary")).toContainText("Groceries");
  await field(p, "Month").fill("2026-03");
  await expect(p.locator(".saved-group")).toHaveCount(0);
  await b(p, "Clear filters").click();
  await editSaved(p, "Groceries", "SHOP/2");
  await item.getByLabel("Notes").fill("Amended");
  await item.getByRole("button", { name: "Save changes" }).click();
  await expect(item).toHaveCount(0);
  await editSaved(p, "Groceries", "SHOP/2");
  await expect(item.getByLabel("Remember rule")).toBeChecked();
  await item.getByRole("button", { name: "Unverify" }).click();
  await pane(p, false);
  await expect(item.getByLabel("Notes")).toHaveValue("Amended");
  await csv(p, "05/05/2026,UPI/SHOP/3,60,");
  await commit(p);
  await expect(row(p, "SHOP/3").getByLabel("Category")).toHaveValue(
    "Groceries",
  );
  const matched = row(p, "SHOP/3");
  await expect(p.getByRole("article")).toHaveCount(1);
  await expect(matched.getByText(/Matches saved rule.*shop/)).toBeVisible();
  const remembered = matched.getByLabel("Remember rule");
  await expect(remembered).toBeChecked();
  await expect(remembered).toBeDisabled();
  await matched.getByLabel("Category").fill("Electricity");
  await expect(matched.getByLabel("Update saved rule")).not.toBeChecked();
  await matched.getByRole("button", { name: "Verify" }).click();
  await b(p, "Show all unverified").click();
  await expect(row(p, "SHOP/1").getByLabel("Category")).toHaveValue(
    "Groceries",
  );
  await editSaved(p, "Electricity", "SHOP/3");
  await matched.getByLabel("Update saved rule").check();
  await matched.getByRole("button", { name: "Save changes" }).click();
  await expect(matched).toHaveCount(0);
  await pane(p, false);
  await expect(row(p, "SHOP/1").getByLabel("Category")).toHaveValue(
    "Electricity",
  );
  await p.reload();
  await expect(p.locator(".review-queue")).toBeVisible();
  await editSaved(p, "Electricity", "SHOP/3");
  await expect(remembered).toBeChecked();
  await expect(matched.getByLabel("Update saved rule")).toHaveCount(0);
  await p.getByText("Saved rules (1)").click();
  confirmNext(p);
  await b(p, "Remove rule shop").click();
  await expect(p.getByText("Saved rules (0)")).toBeVisible();
  await expect(remembered).toBeEnabled();
  await expect(remembered).not.toBeChecked();
  await p.reload();
  await expect(item.getByLabel("Notes")).toHaveValue("Amended");
});

test("Dashboard: monthly net income, transfers, category variance and annual funds", async ({
  page: p,
}) => {
  await p.goto("/");
  await field(p, "Groceries").fill("1000");
  await b(p, "Annual & quarterly").click();
  await field(p, "Insurance premiums").fill("12000");
  await start(p);
  await csv(
    p,
    "01/04/2026,Salary,,10000\n02/04/2026,Food,950,\n03/04/2026,Internal,400,\n04/04/2026,Insurance,2000,",
  );
  await commit(p);
  for (const [raw, category] of [
    ["Food", "Groceries"],
    ["Insurance", "Insurance premiums"],
    ["Internal", "Self-transfer"],
  ]) {
    const item = row(p, raw);
    if (raw === "Internal")
      await item
        .getByRole("combobox", { name: "Bucket" })
        .selectOption("self_transfer");
    await item.getByLabel("Category").fill(category);
    await item.getByRole("button", { name: "Verify" }).click();
    await expect(item).toHaveCount(0);
  }
  await go(p, "Dashboard");
  await field(p, "Report month").fill("2026-04");
  await expect(p.locator(".flowbar")).toContainText("₹7,050");
  await expect(p.locator(".funds")).toContainText("₹2,000 spent of ₹12,000");
  await expect(p.locator("tr").filter({ hasText: "Groceries" })).toContainText(
    "Warning",
  );
  await expect(
    p.locator("tr").filter({ hasText: "Insurance premiums" }),
  ).toContainText("Over");
  await b(p, "Previous month").click();
  await expect(p.getByText(/No bank transactions/)).toBeVisible();
  await b(p, "Next month").click();
  await expect(p.locator(".flowbar")).toContainText("₹7,050");
});

test("Portfolio: add, reprice, backfill, edit, cancel and delete", async ({
  page: p,
}) => {
  await p.goto("/#portfolio");
  await b(p, "Add holding").click();
  await field(p, "Holding name").fill("Test gold");
  await p.getByRole("combobox", { name: "Asset class" }).selectOption("gold");
  await field(p, "Opening investment (₹)").fill("10000");
  await field(p, "Current market value (₹)").fill("11000");
  await field(p, "Monthly SIP target (₹)").fill("500");
  await b(p, "Save holding").click();
  await expect(p.locator(".kpis")).toContainText("+₹1,000");
  await b(p, "Refresh market values").click();
  await field(p, "Valuation month").fill("2020-03");
  await field(p, "Test gold").fill("9500");
  await b(p, "Save values").click();
  await expect(p.getByText(/Market values saved/)).toBeVisible();
  await expect(p.locator(".kpis")).toContainText("₹11,000");
  await b(p, "Edit Test gold").click();
  await field(p, "Holding name").fill("Gold fund");
  await b(p, "Save holding").click();
  await b(p, "Edit Gold fund").click();
  p.once("dialog", (d) => d.dismiss());
  await b(p, "Remove").click();
  await expect(field(p, "Holding name")).toHaveValue("Gold fund");
  confirmNext(p);
  await b(p, "Remove").click();
  await expect(p.getByText("Holdings (0)")).toBeVisible();
});
