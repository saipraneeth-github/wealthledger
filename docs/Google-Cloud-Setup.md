# Google sign-in and Sheets setup

This guide covers the multi-user preview. Keep a copy of your current JSON backup before trying the preview. Use synthetic data on a trusted HTTPS origin or localhost. A separate browser profile is recommended on shared computers.

## If you're using an existing installation

1. Select **Enable Google sign-in**, then **Continue with Google**. A configured host supplies the public client ID. If the ID field is empty, ask the host for the ID or follow the self-hosting instructions below.
2. Follow [device protection setup](Local-Protection.md). On your first visit choose **Set up my blueprint** for a new ledger, or **Connect or restore data** for an existing one. The app never assumes the first person to sign in owns the old local ledger.
3. Under **Data & sync**, choose **Connect Google Sheets** only if you want cloud sync. Select the same Google account. If access is denied, check the test-user list with the operator.
4. Create a new master only once. For an existing master, select **Choose from Google Drive**. Pick the authorized spreadsheet inside WealthLedger. Only open **Grant file access** if it is missing. Review the comparison before confirming. Repeat on the second device with the same account and sheet. Keep Drive sharing restricted.
5. To move from a previous offline installation, use **Back up JSON** there and **Restore JSON** in the intended account. The old database remains in the original profile. The locker and column mappings are excluded. Recreate those on each device. Never restore a personal backup into the demo.
6. After refreshing a personal workspace, unlock it with your device passphrase. On later visits, check the account, last sync and sheet name under **Data & sync**. The title refreshes during comparison. Older links may initially display **Master spreadsheet**. Select **Reauthorize & sync** if Google access has expired or the tab was reloaded. With active access, use **Compare & sync**. Both open a preview. Select **Confirm sync** to apply changes or **Cancel** to leave the ledger and spreadsheet unchanged. **Sheet settings** contains **End Sheets session** and **Disconnect sheet**. Disconnecting forgets the link and its sync history on this device.
7. Use the account button in the top bar to sign out before switching users. Ending the Sheets session only ends the current tab's Sheets connection. To withdraw Google authorization use your Google account's third-party app settings.

## For a self-hosted deployment

1. Create a Google Cloud project and [enable the Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
2. Open [Google Auth Platform](https://console.cloud.google.com/auth/branding), select **Get started** if needed, then complete Branding, Audience and contact information. Use External for a personal Gmail test and keep the app in Testing. Add each Sheets tester in **Audience → Test users**.
3. In **Data Access**, review the requested permissions. Identity uses Google Sign-In. The separate spreadsheet connection requests openid, email and `https://www.googleapis.com/auth/drive.file`. Add this scope. Remove the broad spreadsheets scope from the consent configuration when retiring older builds that still depend on it.
4. Under [Clients](https://console.cloud.google.com/auth/clients), create a **Web application**. Add the exact authorized JavaScript origin for each trusted deployment. Local testing examples are `http://localhost` and `http://localhost:5173`. Add `http://localhost:4173` if using Vite preview. Omit paths and fragments. No redirect URI is required for this popup flow.
5. Copy **only the client ID** ending in `.apps.googleusercontent.com`. Never provide a client secret, tokens or credentials JSON. Set `VITE_GOOGLE_CLIENT_ID` in an ignored .env.local or the hosting provider's build environment. Rebuild after changing it. For GitHub Actions use a repository variable with the same name. For a manual configuration use Google sign-in settings on the login screen.
6. Test each account in a separate browser profile, then test both in one profile. Use the wrong account once during Sheets consent. The app should refuse the connection without writing to the sheet.
7. Before a public launch, use a dedicated origin, complete applicable Google verification and privacy requirements, and review the encryption and recovery flows. Scripts running at the same origin can compromise an unlocked ledger.

## Google Picker and file access

Use the same Google Cloud project for the web client, restricted browser key and numeric project number. Only the chooser needs a Picker key. Creating a new master and continuing to use an already authorized file work without opening Picker.

1. Keep Sheets API enabled. Enable the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) and [Google Picker API](https://console.cloud.google.com/apis/library/picker.googleapis.com). Copy the numeric **Project number** from the project dashboard.
2. Under [APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), create an API key for the browser. Under **Application restrictions**, choose **Websites** and add **both** `http://localhost:5173/*` and `https://docs.google.com/*` as separate entries for this preview. Picker loads from the Google Docs domain. Omitting it can cause “The API developer key is invalid.” For other hosts replace the localhost entry with the actual app origin followed by `/*`. Keep the Docs entry. These are API key website restrictions, separate from OAuth JavaScript origins. Use a separate key for production. Under **API restrictions**, select **Restrict key** and allow Google Picker API and Google Drive API. Save the restrictions before using the key.
3. For a manual test, connect Sheets. For an unlinked account, click **Choose from Google Drive**. If your file is missing, expand **Grant file access → Picker settings** and confirm the project number. Enter the restricted key directly in the app. A linked master uses the Sheets API directly. Grant controls appear only after a permission or file access failure. Settings are saved in encrypted preferences after a valid selection. Do not paste secrets in chat or commit credentials.
4. Hosts can preconfigure `VITE_GOOGLE_PICKER_KEY` and `VITE_GOOGLE_PROJECT_NUMBER` alongside `VITE_GOOGLE_CLIENT_ID` in ignored local build settings, GitHub Actions repository variables or Vercel build settings. Rebuild afterward. Browser configuration is visible to visitors. Never include a client secret or unrestricted key.
5. For a file that needs access, click **Open Google Picker**. Select a single native Google Sheet that you can edit. For a saved link select that exact file. Verify the title, ID and proposed changes. If no selection returns, choose **Cancel selection** and retry. For an already authorized sheet use **Compare & sync**, pasting the URL first if no sheet is linked. The app brings the comparison into view, including when there are no changes. Choosing a file grants Google access even if you cancel the subsequent comparison. The app does not write on selection. Only confirm a reviewed preview. Creating a new master is separate and uploads on confirmation.
6. Earlier builds requested broad spreadsheet access. A new token uses file-specific access, but upgrading does not erase earlier Google grants. Review [Google Account connections](https://myaccount.google.com/connections). Removing the old grant can interrupt other deployments using the same app. Reconnect and reselect the saved sheet if required. Disconnecting locally leaves Google's grant in place.
7. For a two-account check, use two private disposable sheets. Cancel the chooser once, then select the matching test sheet. Confirm the preview always targets the correct ID. Repeat for the second account. Keep production ledgers out of the test.

Google can authorize multiple files for one app. The picker filters for native spreadsheets. The active workspace uses one master ID. A different selection during access recovery is rejected before the app reads or writes it. Pasting an ID alone cannot grant access. See [Google's Picker setup](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample) and [file-specific authorization](https://developers.google.com/workspace/sheets/api/scopes).

## If Google Picker opens a second sign-in window

After choosing a file, return to WealthLedger. A Google file permission can change without Picker sending a selection to the page. While Picker is open, WealthLedger checks the first page of editable, authorized spreadsheets for new access. It also checks for focus returning from another window. If no file ID arrives, it stops waiting after one minute at most once Picker has opened.

If the app recovers without a file ID, it either compares the previously linked master or shows the updated authorized list for an explicit choice. Always check the destination shown in the preview, especially if you meant to select a different sheet. The recovery path never changes the linked ID automatically. A refresh by itself cannot confirm an upload or download.

If you want to stop, close the extra window and dismiss the underlying Google panel. Press Escape in WealthLedger or select **Cancel selection**. Leave the existing sheet link intact.

- For a linked sheet, select **Compare & sync** or **Reauthorize & sync**. If a previous permission check failed, **Retry linked sheet** checks the same ID without opening Picker.
- For an unlinked workspace, connect Sheets and select **Choose from Google Drive**. The app asks the [Drive files list API](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list) for native spreadsheets within the existing file-specific grant. Only editable results are displayed. Choose a result to compare. You can also paste the URL of an already authorized spreadsheet.
- If permission is missing, only a successful grant will make the file accessible. Retry Google Picker in a supported browser with the same test Google account. A different browser profile starts with separate local data. Use disposable data, review the destination and cancel the preview if unsure.

## What stays local

The app verifies Google's signed ID token against Google's public keys and checks its audience, issuer, lifetime, nonce and verified email. The local workspace name is derived from the Google subject identifier. Each account has its own six Dexie stores, monthly income, locker, mapping presets, sheet link and sync fingerprints. Authentication tokens remain in memory.

After device setup and PWA caching, use **Unlock offline** for local access. To sync, use Google sign-in and the device passphrase. The shared demo is unencrypted. The password locker encrypts saved PDF passwords independently.

See [Google's web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [ID token guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), and [Sheets permissions](https://developers.google.com/workspace/sheets/api/scopes).
