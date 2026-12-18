/// <reference types="google.picker" />
/// <reference types="gapi" />
import { DataError } from "./snapshot";
import { sheetId } from "./sheets";

export const spreadsheetMime = "application/vnd.google-apps.spreadsheet";
export const missingSelection = Symbol("missingSelection");
const failure = () =>
  new DataError(
    "Google Picker could not open. Check that the API key allows both websites listed in Picker settings. Verify the project number and that Google Picker API is enabled.",
  );
async function loadPicker() {
  if (typeof google !== "undefined" && google.picker?.PickerBuilder) return;
  if (typeof gapi === "undefined") {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(failure());
      };
      const timer = setTimeout(fail, 20000);
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  await new Promise<void>((resolve, reject) => {
    const fail = () => reject(failure());
    gapi.load("picker", {
      callback: () => resolve(),
      onerror: fail,
      timeout: 20000,
      ontimeout: fail,
    });
  });
}
export async function pickSheet(
  token: string,
  project: string,
  key: string,
  signal: AbortSignal,
  accessChanged: () => Promise<boolean>,
) {
  if (!/^\d{4,20}$/.test(project) || !/^AIza[\w-]{30,60}$/.test(key))
    throw new DataError(
      "Enter the Google Cloud project number and a restricted browser API key in Picker settings.",
    );
  await loadPicker();
  if (signal.aborted) return null;
  return new Promise<string | null | typeof missingSelection>(
    (resolve, reject) => {
      const api = google.picker;
      let picker: google.picker.Picker | undefined;
      let finished = false;
      const cancel = () => finish(null);
      const escape = (event: KeyboardEvent) => {
        if (event.key === "Escape") cancel();
      };
      // A separate Google sign-in window can close without notifying the
      // embedded Picker. Allow the normal callback to win after focus returns.
      let away = false;
      let grace: number | undefined;
      function focusChanged() {
        if (document.hidden || !document.hasFocus()) {
          away = true;
          window.clearTimeout(grace);
          grace = undefined;
        } else if (away && grace === undefined) {
          grace = window.setTimeout(() => finish(missingSelection), 1800);
        }
      }
      // An embedded frame can retain focus even after its popup closes.
      // Access is evidence for a recheck, never proof of a selected ID.
      let poll: number;
      let recovery: number | undefined;
      // Focus can return to Google's child frame without a top-window event.
      const focusCheck = window.setInterval(focusChanged, 300);
      async function checkAccess() {
        if (finished) return;
        try {
          if (await accessChanged()) {
            // Drive can reflect the grant before Picker finishes its callback.
            if (!finished)
              recovery = window.setTimeout(
                () => finish(missingSelection),
                1200,
              );
            return;
          }
        } catch {
          // Picker still works if the optional Drive metadata check fails.
        }
        if (!finished) poll = window.setTimeout(checkAccess, 4000);
      }
      const timeout = window.setTimeout(() => finish(missingSelection), 60000);
      function finish(
        id: string | null | typeof missingSelection,
        error?: DataError,
      ) {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        window.clearTimeout(poll);
        window.clearTimeout(recovery);
        window.clearInterval(focusCheck);
        window.clearTimeout(grace);
        window.removeEventListener("blur", focusChanged);
        window.removeEventListener("focus", focusChanged);
        document.removeEventListener("visibilitychange", focusChanged);
        window.removeEventListener("keydown", escape, true);
        window.removeEventListener("pagehide", cancel);
        signal.removeEventListener("abort", cancel);
        try {
          picker?.setVisible(false);
        } catch {
          // Google may already have removed its frame.
        }
        try {
          picker?.dispose();
        } catch {
          // Cleanup must not discard an already validated result.
        }
        if (error) reject(error);
        else resolve(id);
      }
      try {
        picker = new api.PickerBuilder()
          .setTitle("Choose your WealthLedger spreadsheet")
          .addView(
            new api.DocsView(api.ViewId.SPREADSHEETS)
              .setMode(api.DocsViewMode.LIST)
              .setMimeTypes(spreadsheetMime),
          )
          .setSelectableMimeTypes(spreadsheetMime)
          .setMaxItems(1)
          .setAppId(project)
          .setDeveloperKey(key)
          .setOAuthToken(token)
          .setCallback((data) => {
            if (data.action === api.Action.CANCEL) return cancel();
            if (data.action === api.Action.ERROR)
              return finish(null, failure());
            if (data.action !== api.Action.PICKED) return;
            const doc = data.docs?.[0];
            let id: string;
            try {
              if (
                data.docs?.length !== 1 ||
                !doc ||
                // Some selections omit optional metadata. The Sheets API
                // must still accept this ID before any preview or write.
                (doc.mimeType && doc.mimeType !== spreadsheetMime) ||
                doc.driveError ||
                typeof doc.id !== "string"
              )
                throw Error();
              id = sheetId(doc.id);
            } catch {
              return finish(
                null,
                new DataError(
                  "Choose one native Google spreadsheet with edit access.",
                ),
              );
            }
            finish(id);
          })
          .build();
        signal.addEventListener("abort", cancel, { once: true });
        window.addEventListener("pagehide", cancel);
        window.addEventListener("keydown", escape, true);
        window.addEventListener("blur", focusChanged);
        window.addEventListener("focus", focusChanged);
        document.addEventListener("visibilitychange", focusChanged);
        poll = window.setTimeout(checkAccess, 3000);
        picker.setVisible(true);
      } catch {
        finish(null, failure());
      }
    },
  );
}
