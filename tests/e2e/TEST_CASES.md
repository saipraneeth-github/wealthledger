# WealthLedger browser checks

Run `npm run build` and then `npm run test:e2e` on a desktop with Chrome installed. Watch one visible window at a time. Each case starts with fresh browser storage. The mobile project emulates a 360 × 800 phone in Chrome. All files, credentials and amounts are synthetic.

## Automated journeys

The source column names the corresponding .pw.ts file and test in that file, in order. Choose **Open demo workspace** for local journeys, including M01 on each offline launch. Use Google sign-in plus the device passphrase for Sheets. Unlock offline gives local access only. The auth and sync tests use locally signed test credentials and simulated Google services.

| ID | Source | Steps to repeat | Expected result |
| --- | --- | --- | --- |
| SEC02 | migration 1 | Seed an older personal database with a test plan and a linked sheet. Convert and inspect raw browser storage. | Income, rent and sheet remain available after unlock. Stored budget and link no longer contain the original text. |
| SEC01 | security 1 | Set up a device passphrase, save income and rent, export an encrypted backup, change the plan and restore. Lock, reload offline, test invalid and valid passphrases, then simulate five minutes idle. | Incorrect backup and device passphrases fail. Restored values survive offline. No Sheets authorization is available. Inactivity closes the ledger. |
| PICK01 | picker 1 | Connect with simulated file-specific consent. Use Choose from Google Drive and check an editable spreadsheet without loading Picker. Expand Grant file access, cancel Google Picker, close a separate popup without a callback while Drive grants access, send a delayed selection and also check Escape cancellation, reject a PDF, preview a selected spreadsheet and cancel. Create a master, simulate a missing permission, pick another file and then the original. | Linked comparison bypasses Picker. Picker only opens from the explicit permission flow. An unlinked workspace refreshes the file list. An existing link opens a labeled preview of its saved destination. Late responses have no effect. No selection writes a file. An unrelated ID cannot replace the master. Reselecting the original with only its ID returns a focused comparison. Confirming an unchanged ledger reports that it is up to date without writing. |
| AUTH01 | auth 1 | Open a protected page directly. Try a mismatched nonce, then sign in as A. Save income and rent. Try connecting Sheets as B. Sign out with another tab open, switch to B, reload, unlock with the passphrase alone, return to sign-in, open the demo, then return to A. | Invalid credentials and mismatched Sheets access fail. Both A tabs close the ledger. B and demo start blank. A retains the saved plan and the previous unscoped income is untouched. |
| WL01 | ledger 1 | Enter ₹1,00,000 income, ₹24,000 rent and ₹12,000 annual insurance. Go offline, reload, open all six sections. | ₹75,000 remains after the monthly plan. Each page fits the viewport. |
| WL02 | journeys 1 | Enter ₹1,000 income. Try a duplicate category. Add ₹3,600 quarterly tuition with notes, cancel a rename, remove tuition and enter a gold target. | Duplicate rejected, ₹200 monthly shortfall, cancelled edit discarded, target counted. |
| WL03 | journeys 2 | Start without accounts. Add bank ₹10,000.25, wallet ₹500 and card debt ₹2,000. Try duplicate name, rename, cancel removal then confirm. | Net balance changes from ₹8,500.25 to ₹10,500.25 only after removal. |
| WL04 | journeys 3 | Try a broken PDF. Upload signed XLSX rows −90 and +450. Save mapping, break it, reload preset, import and try removing the account. | Error is recoverable. Debit ₹90 and credit ₹450. Invalid mapping flagged. Linked account retained. |
| WL05 | ledger 4 | Offline, upload an encrypted PDF, create locker, retry wrong password, opt in to save, cancel preview, open next PDF, reload, cancel unlock, export JSON. | Second statement previews two rows automatically. Reload prompts for master passphrase. Backup excludes locker and passwords. |
| WL06 | journeys 4 | Import two SHOP debits. Try missing category and nonmatching rule. Remember shop, filter, edit notes, unverify, import another match, remove rule and reload. | Errors prevent invalid verification. Both existing and future matches get Groceries. Notes persist after rule removal. |
| WL07 | ledger 2 | Import ₹400 and ₹500 fund debits. Create linked holding with remembered rule. Reimport, revalue at ₹1,100 and download Excel. | Two duplicates skipped. ₹900 invested, ₹200 gain. Four tabs, two transaction rows and correct investment cells. |
| WL08 | journeys 5 | Import April salary ₹10,000, groceries ₹950, transfer ₹400 and insurance ₹2,000. Classify, check April, switch to March and back. | ₹7,050 surplus, transfer excluded. Groceries warning, insurance over monthly plan and ₹2,000 of ₹12,000 spent this year. March empty. |
| WL09 | journeys 6 | Add gold at ₹10,000 cost and ₹11,000 value with SIP. Backfill ₹9,500 for March 2020, rename, cancel deletion, then confirm. | ₹1,000 gain initially. Historical entry preserves latest value. Only confirmed deletion removes holding. |
| WL10 | ledger 3 | Back up ₹82,000 income, change to ₹100, upload invalid JSON then valid backup and confirm replacement. | Invalid data offers no replacement. Confirmed restore recovers ₹82,000. |
| WL11 | sync 1 | With simulated Google endpoints, enable sign-in, create sheet, edit different fields on both sides, then edit the same field. Change remote data during preview, retry and disconnect. | No Google sign-in script before opt-in. Six tabs created. Independent edits merged, stale write blocked, chosen sheet value retained after disconnect. |

## Extended coverage

M01 and M02 have browser simulations and require a final check on physical devices with authorized test accounts. M03 through M07 run in visible Chrome. M03 and M06 share the WL07 test, M05 extends WL05, and M02 extends WL11. M01, M04 and M07 are separate ledger tests.

| ID | Steps | Expected result |
| --- | --- | --- |
| M01 | Install from Chrome on Android or Add to Home Screen on iOS, close the app, enable airplane mode and reopen. | App opens standalone with saved plan and transactions. |
| M02 | With an authorized test Google account, create a disposable master sheet, connect its ID on a second device, compare and confirm edits both ways. Revoke access and retry. | Values converge without duplicates. Revocation leaves local data intact. |
| M03 | Use WL07, with a ₹1,000 grocery plan. Check allocation and growth at ₹1,100. Make the M06 correction, hover cash flow and spending bars, open monthly figures and switch to March. | One 100% slice. April has ₹400 expenses, ₹500 investments, ₹1,100 portfolio value and ₹200 net worth. March becomes the last row. |
| M04 | Drop a multi-page synthetic statement with wrapped UPI descriptions and repeated headers. Compare every preview row with the file before importing. | Continuations attach once. Headers create no entries. Dates and debit and credit totals match. |
| M05 | Open a saved statement after locking. Try the wrong master passphrase, cancel, then unlock correctly. Try a different account with a different password. | Incorrect passphrase does not reveal stored data. Cancellation imports nothing. Account passwords stay separate. |
| M06 | Reclassify one linked investment debit as an expense and save twice. Check holdings, cash flow and exported rows. | Only the remaining purchase contributes to invested principal. No duplicate debit or double counting. |
| M07 | Use Tab, Shift+Tab, Escape and Enter through account and import dialogs, then repeat at 200% CSS zoom. | Keyboard focus returns to Add account and the file chooser respectively. Focused dialog controls stay in view. |

### M01 browser simulation

Check the standalone display mode and icon sizes. Save ₹60,000 income and a ₹42 debit, close the app tab, disconnect the browser context, and reopen the manifest start URL in a fresh tab. Both records should be available offline. The browser profile remains open throughout.

### M02 browser simulation

Use two separate browser profiles against a single simulated Sheets service. Publish ₹1,00,000 income from profile A. Connect by sheet ID in profile B, check that income, change it to ₹85,000 and sync. Change rent to ₹23,000 in A. Verify both changes after sync. Test conflicting edits and stale previews as in WL11. Simulate HTTP 401 and check that the saved title remains visible. Change income locally, reauthorize and cancel. Verify zero additional writes. Reload, sign in and reauthorize again. Confirm a single write, end the session and disconnect under Sheet settings. Check that both copies retain the updated income.

## Guided device checks

Use a disposable profile and a blank ledger. Stop at the first unexpected result. Do not enter real income, statements, account numbers or passwords. These checks can be performed before any bank import.

### M01 · Phone installation and offline restart

1. Identify the phone platform and confirm that a test HTTPS address is available. A laptop localhost URL cannot open the laptop app on the phone.
2. Open the test site in Chrome on Android or Safari on iPhone. Use Install app or Add to Home Screen, then launch WealthLedger from the new icon.
3. In Blueprint enter ₹60,000 expected income, ₹20,000 rent and ₹12,000 annual insurance. Leave other targets at zero. Check that ₹39,000 remains monthly.
4. Add a bank account named Offline test with ₹0 opening balance. Import a test CSV with the following two lines and check the preview before confirming.

   ```csv
   Date,Narration,Debit,Credit
   02-04-2026,UPI/Offline,42,
   ```

5. Close the app, turn on airplane mode and make sure Wi-Fi is off. Open the app from its icon. Check the ₹39,000 plan and the single ₹42 debit under Transactions. Restore connectivity.

### M02 · Live sync with disposable data

1. Use the same test site on both devices. Follow the Google setup in the README with a test account and authorized origin. Enter credentials only on Google's sign-in screen.
2. On the phone, sign in to a fresh personal test workspace. Repeat the M01 plan and debit there. Open Data & sync. Select Connect Google Sheets with the same account and create a new master sheet. Confirm it has six tabs and one transaction.
3. On a clean laptop profile, connect the test sheet by ID, choose Compare & sync, and review the preview. Stop if it proposes unexpected deletions or conflicts. Confirm and verify the phone's plan and debit.
4. On the laptop change rent to ₹21,000. Sync the laptop, then the phone. Confirm ₹38,000 remains and the debit still appears exactly once.
5. Change expected income on the phone to ₹62,000. Sync in reverse order. Check that the laptop shows ₹40,000 remaining.
6. Revoke the test app's Google access and retry. Verify that synchronization requires renewed authorization and that the local plan and debit remain. Disconnect the test sheet on both devices.

