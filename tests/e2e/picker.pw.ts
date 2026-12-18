import { test, expect } from "@playwright/test";
import { identityMock, login } from "./google";
test.use({ serviceWorkers: "block" });
test("Picker selection, cancellation, file mismatch and recovery without silent writes", async ({
  page,
}) => {
  test.setTimeout(90000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const master = "synthetic-master-id";
  const mime = "application/vnd.google-apps.spreadsheet";
  const key = "AIza" + "a".repeat(35);
  let selection = "cancel",
    pickerLoads = 0,
    reads = 0,
    writes = 0,
    denied = false;
  let sheets: {
    properties: object;
    data: { rowData: { values: { userEnteredValue: object }[] }[] }[];
  }[] = [];
  await identityMock(page);
  await page.exposeFunction("pickerSelection", () => selection);
  let lists = 0;
  let granted = true;
  await page.route("https://www.googleapis.com/drive/v3/files?*", (route) => {
    lists++;
    const request = route.request();
    expect(request.method()).toBe("GET");
    expect(request.headers().authorization).toBe("Bearer fixture");
    const query = new URL(request.url()).searchParams;
    expect(query.get("q")).toContain(mime);
    return route.fulfill({
      json: {
        files: !granted
          ? []
          : [
              {
                id: master,
                name: "Test ledger",
                mimeType: mime,
                capabilities: { canEdit: true },
              },
              {
                id: "readonly-master-id",
                name: "Read only",
                mimeType: mime,
                capabilities: { canEdit: false },
              },
              {
                id: "unrelated-file-id",
                name: "Other document",
                mimeType: "application/pdf",
                capabilities: { canEdit: true },
              },
            ],
      },
    });
  });
  await page.route("https://apis.google.com/js/api.js", (route) => {
    pickerLoads++;
    return route.fulfill({
      contentType: "application/javascript",
      body: `
 window.gapi={load:(name,config)=>config.callback()};
 window.google.picker={
 Action:{PICKED:"picked",CANCEL:"cancel",ERROR:"error"},
 ViewId:{SPREADSHEETS:"spreadsheets"},
 DocsViewMode:{LIST:"list"},
 DocsView:class{constructor(view){this.view=view}setMode(mode){this.mode=mode;return this}setMimeTypes(m){this.mime=m;return this}},
 PickerBuilder:class{
 setTitle(){return this}
 addView(v){this.view=v;return this}
 setSelectableMimeTypes(m){this.mime=m;return this}
 setMaxItems(n){this.limit=n;return this}
 setAppId(id){this.app=id;return this}
 setDeveloperKey(k){this.key=k;return this}
 setOAuthToken(t){this.token=t;return this}
 setCallback(callback){this.callback=callback;return this}
 build(){return this}
 async setVisible(visible){
 if(!visible){document.body.dataset.picker="hidden"; return}
 document.body.dataset.picker="visible";
 if(this.view.mode!=="list")return this.callback({action:"error"});
 if(this.view.view!=="spreadsheets"||this.view.mime!=="${mime}"||this.mime!==this.view.mime||this.limit!==1||this.app!=="123456789"||this.key!=="${key}"||this.token!=="fixture")return this.callback({action:"error"});
 const pick=await window.pickerSelection();
 if(pick==="popup"||pick==="orphan"){
   window.addEventListener("fixture-late-pick",()=>this.callback({action:"picked",docs:[{id:"unexpected-sheet-id",mimeType:this.mime}]}),{once:true});
   const popup=window.open("about:blank","chooseSheet","width=520,height=440");
   popup.document.body.innerHTML='<h1>Test ledger</h1><button onclick="window.close()">Select spreadsheet</button>';
  if(pick==="orphan")popup.document.querySelector("button").onclick=function(){this.textContent="Selected"};
   return;
 }
 if(pick==="silent")return;
 if(pick==="minimal")return this.callback({action:"picked",docs:[{id:"synthetic-master-id"}]});
 this.callback(pick==="cancel"?{action:"cancel"}:{action:"picked",docs:[{id:pick,mimeType:pick==="bad-type"?"application/pdf":this.mime}]})
 }
 dispose(){document.body.dataset.picker=document.body.dataset.picker==="hidden"?"disposed":"unexpected"}
 }};
 `,
    });
  });
  await page.route("https://sheets.googleapis.com/**", (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (req.method() === "POST") {
      writes++;
      if (path.endsWith("spreadsheets")) {
        sheets = req.postDataJSON().sheets;
        return route.fulfill({ json: { spreadsheetId: master } });
      }
      return route.fulfill({ status: 400, json: {} });
    }
    reads++;
    if (denied) return route.fulfill({ status: 404, json: {} });
    if (!path.includes(master)) return route.fulfill({ status: 403, json: {} });
    if (path.endsWith("batchGet"))
      return route.fulfill({
        json: {
          valueRanges: sheets.map((s) => ({
            values: s.data[0].rowData.map((r) =>
              r.values.map((c) => Object.values(c.userEnteredValue)[0]),
            ),
          })),
        },
      });
    return route.fulfill({
      json: {
        properties: { title: "Disposable sheet" },
        sheets: sheets.map((s, sheetId) => ({
          properties: { ...s.properties, sheetId },
        })),
      },
    });
  });
  await page.goto("/");
  await login(page);
  await button("Connect or restore data").click();
  await button("Connect Google Sheets").click();
  const choose = button("Open Google Picker");
  const direct = button("Choose from Google Drive");
  const grant = page.getByText("Grant file access", { exact: true });
  // Chromium automation normally keeps every tab focused, even behind a popup.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  async function loseCallback(leaveOpen = false) {
    granted = false;
    selection = leaveOpen ? "orphan" : "popup";
    const opened = page.waitForEvent("popup");
    await choose.click();
    const popup = await opened;
    await popup.bringToFront();
    if (leaveOpen) {
      await popup.getByRole("button", { name: "Select spreadsheet" }).click();
      await expect(popup.getByText("Selected")).toBeVisible();
    } else
      await Promise.all([
        popup.waitForEvent("close"),
        popup.getByRole("button", { name: "Select spreadsheet" }).click(),
      ]);
    granted = true;
    denied = false;
    if (!leaveOpen) await page.bringToFront();
    return popup;
  }
  await expect(direct).toBeVisible();
  await expect(choose).toHaveCount(0);
  expect(lists).toBe(0);
  await direct.click();
  const list = page.getByRole("region", { name: "Authorized sheets" });
  await expect(list.getByRole("button")).toHaveCount(1);
  await list.getByRole("button", { name: /Test ledger/ }).click();
  await expect(button("Confirm sync")).toBeVisible();
  expect(writes).toBe(0);
  expect(lists).toBe(1);
  await button("Cancel").click();
  const initialReads = reads;
  expect(pickerLoads).toBe(0);
  await grant.click();
  await page.getByText("Picker settings", { exact: true }).click();
  await expect(
    page.getByText(new URL(page.url()).origin + "/*", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("https://docs.google.com/*", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Google Cloud project number").fill("123456789");
  await page.getByLabel("Picker API key").fill(key);
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await choose.click();
  await expect(page.getByText(/Selection canceled/)).toBeVisible();
  selection = "silent";
  await choose.click();
  await button("Cancel selection").click();
  await expect(page.getByText(/Selection canceled/)).toBeVisible();
  selection = "bad-type";
  await choose.click();
  await expect(page.getByRole("alert")).toContainText(
    "native Google spreadsheet",
  );
  expect(reads).toBe(initialReads);
  await loseCallback();
  await expect(list).toContainText("Google returned without a file ID", {
    timeout: 7500,
  });
  await page.evaluate(() =>
    window.dispatchEvent(new Event("fixture-late-pick")),
  );
  await expect(list).toContainText("Test ledger");
  await expect(button("Confirm sync")).toHaveCount(0);
  expect(reads).toBe(initialReads);
  expect(writes).toBe(0);
  selection = master;
  await choose.click();
  await expect(button("Confirm sync")).toBeVisible();
  expect(writes).toBe(0);
  await button("Cancel").click();
  page.once("dialog", (d) => d.accept());
  await button("Create master sheet").click();
  await expect(
    page.getByText("Master sheet created and populated."),
  ).toBeVisible();
  expect(writes).toBe(1);
  await page.getByText("Sheet settings", { exact: true }).click();
  const loads = pickerLoads;
  await expect(choose).toHaveCount(0);
  await button("Compare & sync").click();
  await expect(button("Confirm sync")).toBeVisible();
  expect(writes).toBe(1);
  expect(pickerLoads).toBe(loads);
  await button("Cancel").click();
  denied = true;
  granted = false;
  await button("Compare & sync").click();
  await expect(page.getByRole("alert")).toContainText("Sheet unavailable");
  await grant.click();
  selection = "silent";
  await choose.click();
  await expect(button("Cancel selection")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("Retry linked sheet")).toBeEnabled();
  await expect(page.locator("body")).toHaveAttribute("data-picker", "disposed");
  const orphan = await loseCallback(true);
  await expect(button("Confirm sync")).toBeVisible({ timeout: 9500 });
  await expect(page.locator("body")).toHaveAttribute("data-picker", "disposed");
  await expect(
    page.getByText(/If the Google chooser is still open/),
  ).toBeVisible();
  expect(orphan.isClosed()).toBe(false);
  await orphan.close();
  await page.bringToFront();
  const recoveredReads = reads;
  await page.evaluate(() =>
    window.dispatchEvent(new Event("fixture-late-pick")),
  );
  await expect(page.getByText(/previously linked sheet/)).toBeVisible();
  expect(reads).toBe(recoveredReads);
  await expect(
    page.getByRole("region", { name: "Sync preview" }),
  ).toContainText(master);
  expect(writes).toBe(1);
  await button("Cancel").click();
  denied = true;
  granted = false;
  await button("Compare & sync").click();
  await expect(page.getByRole("alert")).toContainText("Sheet unavailable");
  await grant.click();
  const before = reads;
  selection = "some-other-file-id";
  await choose.click();
  await expect(page.getByRole("alert")).toContainText("does not match");
  expect(reads).toBe(before);
  denied = false;
  selection = "minimal";
  await choose.click();
  await expect(button("Confirm sync")).toBeVisible();
  await button("Cancel").click();
  denied = true;
  await button("Compare & sync").click();
  await expect(page.getByRole("alert")).toContainText("Sheet unavailable");
  await grant.click();
  denied = false;
  granted = true;
  selection = "silent";
  await choose.click();
  await expect(button("Confirm sync")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Sync preview" }),
  ).toBeFocused();
  await expect(page.getByText("No changes needed")).toBeInViewport();
  await button("Confirm sync").click();
  await expect(page.getByText(/Already up to date/)).toBeVisible();
  expect(writes).toBe(1);
  await expect(
    page.getByRole("link", { name: "Open & share master sheet" }),
  ).toHaveAttribute("href", new RegExp(master));
  expect(pickerLoads).toBe(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    key,
  );
});
