import { test, expect } from "@playwright/test";
import { identityMock, login } from "./google";

test.use({ serviceWorkers: "block" });
test("Workspace actions stay separate and return focus after dismissal", async ({
  page,
}, info) => {
  await identityMock(page);
  await page.goto("/");
  await login(page);
  await page.getByRole("button", { name: "Set up my blueprint" }).click();
  const opener = page.getByRole("button", { name: "Workspace account" });
  const dialog = page.getByRole("dialog", { name: "Workspace account" });
  const widths = info.project.name === "mobile" ? [360, 320] : [1440, 430];
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 320 ? 480 : 800 });
    await opener.click();
    await expect(dialog).toBeVisible();
    const actions = dialog.getByRole("button");
    await expect(actions).toHaveText([
      "Lock now",
      "Sign out and switch account",
      "Cancel",
    ]);
    const boxes = await actions.evaluateAll((buttons) =>
      buttons.map((button) => {
        const { top, bottom, left, width, height } =
          button.getBoundingClientRect();
        return {
          top,
          bottom,
          left,
          width,
          height,
          clipped:
            button.scrollWidth > button.clientWidth ||
            button.scrollHeight > button.clientHeight,
        };
      }),
    );
    for (const [i, box] of boxes.entries()) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.clipped).toBe(false);
      expect(box.left).toBe(boxes[0].left);
      expect(box.width).toBe(boxes[0].width);
      if (i) expect(box.top - boxes[i - 1].bottom).toBeGreaterThanOrEqual(8);
    }
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await dialog.screenshot({
      path: info.outputPath("profile-" + width + ".png"),
      scale: "css",
    });
    if (width === widths[0]) await page.keyboard.press("Escape");
    else await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});
