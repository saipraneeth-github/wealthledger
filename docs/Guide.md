# WealthLedger installation and user guide

[Overview](../README.md) ? [Install](#installation) ? [First budget](#try-a-sample-budget) ? [Import](#import-a-bank-statement) ? [Reports](#review-your-finances) ? [Backups](#export-and-back-up-your-data) ? [Run locally](#local-development)

## Installation

1. Open [WealthLedger](https://saipraneeth-github.github.io/wealthledger/) online in the browser you plan to use.
2. **Android Chrome** ? Open the three-dot menu, choose **Install and create shortcut** or **Add to Home screen**, then choose **Install** and confirm WealthLedger.
3. **Desktop Chrome** ? Use the install icon in the address bar when available and confirm **Install**. You can also use the site directly in a browser.
4. Open WealthLedger from your app launcher. Let the first online load finish before trying it offline.

Browser storage belongs to a particular site and browser profile. A localhost preview, another browser and the published site can each have separate ledgers. Before switching, [back up your current ledger](Local-Protection.md#backup-and-restore) and review [migration instructions](Google-Cloud-Setup.md#if-youre-using-an-existing-installation). Keep the original until you have verified the restored totals.

## Try a sample budget

1. Select **Open demo workspace**. This shared, unencrypted workspace is for fictional data. Start with an empty demo in a fresh browser profile.
2. In **Blueprint**, enter ?1,00,000 expected monthly income and ?24,000 for rent.
3. Under **Annual & quarterly**, enter ?12,000 for insurance and choose annual frequency. The monthly allowance is ?1,000.
4. Set a monthly investment target of ?15,000. Verify that ?60,000 remains each month after expenses and investments.
5. In **Forecast**, set **Years** to 1 and **Months without pay** to 2. To isolate lost income, set **Return (%)** to 0. Ending net worth is ?2,00,000 below the unchanged plan.

For the personal workspace preview, read [Google sign-in and Sheets setup](Google-Cloud-Setup.md) and [device passphrases and recovery](Local-Protection.md). Use synthetic data until independent security review is complete.

## Plan your budget and add accounts

The blueprint lets you enter expected monthly income, recurring expenses and monthly investment targets. Select a category name to rename it, edit its amount, add notes or remove it. Under Annual & quarterly, select a category to set the frequency. Enter the full bill amount. The monthly set-aside divides annual bills by 12 and quarterly bills by 3. The app rounds monthly totals to paise after combining bills. The yearly calculation uses the full bills.

Under Accounts, add a bank account, credit card or wallet using a nickname. Enter the opening balance before your first statement. Enter card debt as a positive amount owed. It appears as a negative balance in the list. Opening balances do not count toward monthly income. Use the pencil to edit or remove an account. Linked transactions prevent removal.

The six ledger stores are in IndexedDB. Starter categories are zero-value planned budgets created only on first use. Expected income is a separate localStorage preference because the six-table schema has no income setting.

Data belongs to this browser profile and origin, including the port. Clearing site data removes your entries. Back up your ledger before changing browsers, domains or ports. The shared demo requires no Google account.

## Import a bank statement

1. Choose an account under Transactions and select Import statement. The browser reads text-based PDFs (up to 300 pages), CSV and the first worksheet of XLSX files. The file limit is 10 MB. Scans without selectable text require a different export from your bank.
2. Review the first data row and column assignments. Save or load a mapping per account and format. Check the direction of transactions, excluded rows, debit and credit totals and balance warnings against the original. Partial checks only compare available checkpoints. No automatic check can prove every transaction was captured.
3. Confirm and import. Repeated rows are identified by the account, date, signed amount and normalized narration. Two legitimate identical payments on the same day can collide. Review the duplicate count.
4. Enter the merchant, bucket, category and optional notes, then choose Verify. Remember rule applies a case-insensitive keyword or slash-delimited RE2 pattern across accounts to matching unverified and future entries. Review and remove rules under Saved rules. Removing a rule leaves the prior tags intact.
5. For an investment debit, choose a holding or create one. Linking records the purchase and adjusts invested capital together. Changing the link reverses the earlier purchase. New holdings start with a zero market valuation pending manual valuation.

### Reviewing statements

After an import, **Latest import** focuses the review queue on newly added transactions. Choose **All unverified** to include earlier entries. The latest import selection lasts until you leave Transactions or change accounts. Reimporting only duplicates returns you to all unverified entries.

Verified transactions move to **By category**. Expand a category to see its entries, then select one to edit it or return it to review with **Unverify**. Category totals show credits minus debits. Search, month and bucket filters apply to both panes. On narrow screens use the two view buttons to switch between panes.

### Local password locker

Under Transactions, expand Password locker or set it up when a protected PDF prompts for a password. Use a unique master passphrase of at least 12 characters. Check Save in encrypted locker when supplying a PDF password. The app stores a working password after successful PDF processing. While unlocked, it tries the file fingerprint first, then other saved passwords for the selected account. When none work, enter the new password and choose whether to save it. You can also bypass the locker and enter a PDF password for a single import.

Only the encrypted payload, salt and nonce are persisted for the locker, separately from Dexie. Web Crypto derives a non-exportable AES-256-GCM key using PBKDF2-HMAC-SHA-256 with 600,000 iterations and a random 16-byte salt. Each write uses a fresh 12-byte nonce. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [MDN AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams).

The unlocked key is scoped to the current tab and expires after ten minutes without locker use, on page exit or reload, or via Lock now. A password must briefly exist in memory to open a file. This protects stored passwords only. It does not encrypt the financial ledger or protect an unlocked session against malicious scripts or extensions. Use a dedicated trusted HTTPS origin or localhost. Keep the locker out of backups, exports and cloud sync. Forget account passwords before removing an account. Delete locker resets all saved passwords across accounts on this device. There is no passphrase recovery.

## Review your finances

### Dashboard

Select a reporting month to see bank income, net expenses, net investment payments and unallocated surplus. The current blueprint is used for every month. Actuals include unverified entries. Use the same category names in Transactions and Blueprint so each bank payment appears against its target. Names are matched without regard to case or surrounding spaces. Transfers stay out of cash flow. Expense credits reduce expense totals. Savings rate is the share of income left after expenses, including money invested.

Expenses are marked Warning from 90% of plan through 100% and Over above that. Investment targets are Met at 100%. Variance is actual minus planned. A dash indicates a percentage with no positive denominator. Budget adherence deducts category overspending from 100% in proportion to the total expense budget and stops at zero. Underspending in one category cannot mask overspending elsewhere.

Annual sinking funds show January through the selected month against the full calendar-year plan. Quarterly bills count four times per year. The 12-month cash flow ends in the selected month. The first four dashboard indicators always use the latest figures.

### Portfolio

Add an existing holding with its original invested amount, opening date and current value. Exclude capital already recorded by linked bank debits. A manual opening investment records a buy in the ledger without creating a bank debit. Monthly SIP progress uses linked bank buys and each holding's own target. The blueprint remains the source of category-level investment targets.

Select Refresh market values to record a month's total value per holding in rupees. Blank inputs skip that holding. Zero records an explicit zero. Save again for the same month to correct it. Older entries preserve newer values. These monthly records live in an optional `valuations` map within each investment in the existing IndexedDB store. No price service or background market feed is used.

Net worth combines account opening balances, all signed bank movements and the latest market values. Import both sides of internal transfers. Opening balances are assumed to predate tracked movements. Unvalued holdings count as zero until priced and trigger a warning. Portfolio gain compares latest valuations with invested capital. The trailing wealth chart shows only months with complete marks for active holdings. Its monthly figures table provides the chart data in text form.

### Forecast

Open **Forecast** to compare your Blueprint with a change in pay, spending or monthly investments. Try a pay break or a one-off expense. Review the lowest cash balance as well as ending net worth. [See the worked example and assumptions](Forecast.md).

## Export and back up your data

### Excel and JSON

Use **Export Excel** on any screen. The workbook has four tabs. Summary and Plan_vs_Actual use the dashboard report month. All_Transactions includes all accounts and all dates, with separate debit and credit columns. Investments uses the latest market marks. Exported cells contain values and no executable formulas.

Open **Data & sync** from the sidebar or the cloud icon on mobile. Choose **Encrypted backup** for a passphrase-protected JSON snapshot. **Back up JSON** saves the six ledger tables, monthly income and monthly investment values in plain text. Excel exports and plain JSON backups expose financial data to anyone who can read the files. Store them privately. Original statements, Google tokens, the password locker and bank column presets are excluded.

For **Restore JSON**, choose a WealthLedger backup and review the record counts. Save a backup of the current device before confirming replacement. Validation checks the format and record links. A confirmed restore replaces the local ledger and income, disconnects Sheets and leaves this device's password locker untouched. Excel files cannot restore a ledger.

## Local development

Use Node 22.12+ and npm.

```sh
npm install
npm run dev
```

Run `npm test` for the unit tests. Run `npm run build` followed by `npm run preview` to try the production service worker on localhost. For mobile installation, serve the contents of `dist/` over HTTPS, open the site and select Install app or Add to Home Screen. Load it online once before going offline.

### Deploy a static copy

Use a dedicated, trusted origin for financial data. Projects on different paths under the same hostname share browser storage. Never commit statements, backups, credentials or private test files. Deploy only the generated `dist/` directory.

**GitHub Pages**

1. Push the project to a GitHub repository. Use a public repository if required by your free plan.
2. Under Settings → Pages, select GitHub Actions as the source. Optionally set the repository Actions variable `VITE_GOOGLE_CLIENT_ID` to your public web client ID.
3. Under Actions, choose Deploy WealthLedger to Pages → Run workflow. The included manual workflow installs locked dependencies, runs tests, checks types, builds the app and uploads only `dist/`. Relative asset URLs and hash navigation support project paths.
4. Open the deployment URL on each device. See [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [Vite static deployment](https://vite.dev/guide/static-deploy).

**Vercel Hobby**

Import the repository into a personal project. Select the Vite preset, use `npm run build` and publish `dist`. Optionally add the same public client ID as a build environment variable before deploying. Register the stable production origin for OAuth. See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite).

### Optional Google Sheets setup

1. In [Google Cloud](https://console.cloud.google.com/), select a project, enable Google Sheets API and configure the OAuth consent screen. For an external testing app, add your own account to the test users.
2. Create an OAuth client of type **Web application**. Add each authorised JavaScript origin including scheme and port, without paths or fragments. Examples include `http://localhost:5173`, `http://localhost:4173` and `https://YOUR-USER.github.io`. Use the origin shown in Google sign-in settings. See [Google's client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid).
3. Paste the public client ID into Google sign-in settings or set `VITE_GOOGLE_CLIENT_ID` in an untracked `.env.local` before building. Never supply a client secret. Select **Enable Google sign-in**, then **Continue with Google**. Use **Data & sync → Connect Google Sheets** with the same account. Google Identity Services loads only on request. Access uses the [browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Tokens are kept in memory. Sign in again after a reload or token expiry.
4. Use the [Google Picker setup instructions](Google-Cloud-Setup.md#google-picker-and-file-access) for existing sheets. WealthLedger requests [drive.file](https://developers.google.com/workspace/sheets/api/scopes) plus identity scopes. Google grants access to files created with or selected for this app. The app syncs one linked master per workspace. Review previous grants in your Google Account when upgrading.
5. On your main device, create one master sheet or use **Choose from Google Drive** to select an authorized spreadsheet inside WealthLedger. If missing, use **Grant file access → Open Google Picker**. Pasted links only work for files the app can already access. A new master has accounts, planned_budgets, transactions, categorization_rules, investments and investment_logs tabs. Monthly income is stored in the planned_budgets header alongside the column names. The sheet is an editable financial record. Keep tab names, IDs, headers, hash columns and relationships intact. Keep formulas and custom reports outside the managed tabs, which sync rewrites as literal values.
6. Use **Open & share master sheet** to manage sharing in Google Drive. Grant edit access only to trusted users. On the second device, sign in and choose the **same** sheet. If using a previously authorized URL, select **Compare & sync**. Then review both directions and confirm. Keep a JSON backup before connecting populated devices.
7. The last successful sync stores local row fingerprints. Independent edits merge. Conflicts need a choice of device or sheet for all conflicting rows. Sync pauses for inconsistent relationships, duplicates or unexpected sheet layouts. If devices independently imported the same statement with different IDs, reconcile their data before retrying.
8. Auto sync is optional per session. It checks every minute in a visible, online tab and on reconnect, pausing for deletions and conflicts. Sync rechecks for changed data before writing and uses a Sheets batch update. Simultaneous edits in the final network interval can still race. Avoid editing from multiple devices at exactly the same time. Sync requires network access and is subject to Google quotas and browser storage limits. Disconnecting leaves both the sheet and local ledger intact.

## Development checks

Run `npm run verify` to run unit tests, type checking and the production build. See [AGENTS.md](../AGENTS.md) for the project’s selected ECC practices and separate browser checks.

## Local developer tools

Five ECC skills are under `.agents/skills` at revision `4adeee6732a12d1540f49a4d50a38ce8c97f9a53` with the upstream license in `.agents/ECC-LICENSE`. Four read-only Codex agent profiles live in `.codex/agents`. See AGENTS.md for roles.

Start Codex from the repository root. Use `/hooks` to review and trust the SessionStart hook in a trusted workspace. It reads only the optional, locally maintained `.codex/MEMORY.md`. This file stays outside Git. Never put personal financial details there.

Run `npm run shield` for the local AgentShield configuration scan. The wrapper omits only Azure-key alerts matching npm SHA-512 integrity lines. It reports remaining findings without evidence values and fails on high or critical findings. AgentShield covers recognized configuration files, not the entire application.

After cloning, enable the local Git hook with `git config --local core.hooksPath .githooks`. It checks staged filenames for likely sensitive data and runs the scanner and verification against the working tree. Keep personal files outside the repository. Filename checks cannot recognize every sensitive file.

## Watch the browser tests

Install Chrome and run `npm run build` followed by `npm run test:e2e`. Playwright opens visible Chrome windows sequentially for desktop and phone-sized layouts against a local production preview on port 4186. Use `npm run test:e2e:headed` for desktop only. To watch a single case, run `npm run test:e2e -- --project=desktop -g "protected PDF"`.

See [the browser test cases](../tests/e2e/TEST_CASES.md) for inputs, expected results and remaining device checks. Open `playwright-report/index.html` after a run. Each run replaces the report. Google calls in the sync test are simulated.

The project Playwright MCP entry starts `npm run --silent mcp:playwright` over stdio with visible Chrome and an isolated profile. Check the active MCP configuration before using it because an existing session may still use a global server.

MIT licensed.
