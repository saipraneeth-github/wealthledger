import { expect, test } from "@playwright/test";

test("SBI statement fits the phone without clipping or horizontal scrolling", async ({
  page,
}, info) => {
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 412, height: 914 });
  await page.goto("/#accounts");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Add account").click();
  await page.getByLabel("Account name").fill("SBI Test Account");
  await page.getByRole("spinbutton").fill("25000");
  await button("Save account").click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Transactions" })
    .click();
  await button("Import statement").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "WealthLedger-SBI-Test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`Date,Description,Debit,Credit,Balance
01/12/2026,NEFT/DEMO SALARY,,60000,85000
02/12/2026,UPI/DEMO RENT,20000,,65000
03/12/2026,UPI/DEMO GROCERIES,1500,,63500
04/12/2026,UPI/DEMO INDEX FUND,5000,,58500`),
  });
  const summary = page.locator(".figures");
  await expect(summary).toContainText("4 transactions");
  const table = page.locator(".scroll:visible").last();
  for (const width of mobile ? [412, 360, 320] : [1440, 768]) {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth), {
        timeout: 2000,
      })
      .toBe(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    for (const text of [
      "Credit ₹60,000",
      "Debit ₹26,500",
      "Closing balance ₹58,500",
    ])
      await expect(summary).toContainText(text);
    await expect(table.locator("tbody tr")).toHaveCount(4);
    await expect(table.locator("tbody tr").last()).toContainText("58500");
    await expect(button("Import transactions")).toBeDisabled();
    if (width === 412) {
      await expect(summary).toHaveCSS("display", "grid");
      await page.locator(".statement-preview").screenshot({
        path: info.outputPath("phone-preview.png"),
        scale: "css",
      });
    }
    await page.getByText("Inspect extracted rows").click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByText("Inspect extracted rows").click();
  }
  await button("Cancel").click();
  await expect(page.getByRole("article")).toHaveCount(0);
});
