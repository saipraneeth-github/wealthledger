import { expect, type Page } from "@playwright/test";
export async function pane(p: Page, saved: boolean) {
  const toggle = p.getByRole("button", {
    name: saved ? /^By category/ : /^To review/,
  });
  if (await toggle.isVisible()) await toggle.click();
  await expect(
    p.locator(saved ? ".review-history" : ".review-queue"),
  ).toBeVisible();
  expect(await p.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(
    true,
  );
}
export async function editSaved(p: Page, category: string, raw: string) {
  await pane(p, true);
  const group = p
    .locator(".saved-group")
    .filter({ has: p.locator("summary").filter({ hasText: category }) });
  await expect(group).toBeVisible();
  if ((await group.getAttribute("open")) === null)
    await group.locator("summary").click();
  await group
    .getByRole("button", { name: new RegExp("^Edit .*" + raw) })
    .click();
}
