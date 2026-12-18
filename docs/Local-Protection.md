# Personal workspaces and recovery

This preview uses local encryption. Test with synthetic data on a trusted, dedicated origin. Keep an independent verified backup before conversion. If you still have a Phase 6 tab open, back it up there before refreshing. Close other tabs and avoid opening old builds against a converted ledger.

## Setup and locking

1. Sign in with Google. Choose a strong, unique device passphrase of at least 12 characters and save it in your password manager. Select **Encrypt this workspace**. The device passphrase is separate from Google, backups and the PDF locker.
2. This upgrades only the signed-in workspace on this browser and origin. The six IndexedDB stores upgrade together. Preferences convert separately. If interrupted, reload with the same passphrase. Never clear site data as a troubleshooting step. This migration is one way. The original single-user database, shared demo, existing downloads and Sheets are unchanged.
3. Note the eight-character device profile code in the account menu. **Lock now** closes the workspace across tabs in this profile. Signing out also locks it. Five minutes without activity in a tab triggers the same lock. A suspended tab checks elapsed time when it resumes.
4. Refreshing a personal workspace in the same tab returns to its device passphrase screen. The tab remembers a profile identifier, local access mode and logout marker. The encryption key and Google tokens are discarded. After unlocking, use **Reauthorize & sync** when needed. **Back to sign-in** clears this tab’s shortcut. Explicit lock and sign-out clear it across active tabs.
5. After loading the app online once and allowing the service worker to activate, choose **Unlock offline** for the matching profile. Enter your device passphrase. This allows local work without a Google session. Lock and sign in with Google plus your passphrase to use Sheets.

## Backup and restore

In **Data & sync**, select **Encrypted backup**. Choose a separate backup passphrase and keep it somewhere safe. The downloaded JSON contains an encrypted ledger snapshot. Use **Restore JSON** with the file and enter the backup passphrase. Review totals before selecting **Replace local data**. This replaces the current ledger and disconnects its sheet. Plain JSON restore remains supported. Verify recovery in a separate test profile before relying on a backup.

Google cannot reset the device or backup passphrase. If the local passphrase or browser storage is lost, use another browser profile and recover from the last good backup or synced sheet. Unsynced edits without a backup may be unrecoverable. The PDF locker is excluded and has its own passphrase.

## Protection boundaries

- Each profile and backup has a random 16-byte salt. Web Crypto PBKDF2-HMAC-SHA256 with 600,000 iterations derives independent encryption and indexing key material. AES-256-GCM uses a fresh random 12-byte nonce per encryption. Associated data binds records to a database, table and row ID. The transaction uniqueness index uses HMAC-SHA256.
- Ledger contents, income, sync preferences and column mappings are encrypted. Row IDs, foreign-key links, record counts, ciphertext lengths, workspace identifiers, preference names and application settings remain visible. IDs should never contain personal information. Browser migrations do not guarantee forensic erasure of previous plaintext.
- The app does not store passphrases or Google tokens. The browser or a password manager may offer to remember form inputs. Unlocked sessions expose data to the current page. Encryption cannot protect against malicious code on the origin, compromised devices or an attacker replacing or deleting local data.
- Google Sheets, Excel and **Back up JSON** are plaintext from the app’s perspective. Keep sharing restricted. Only **Encrypted backup** creates a passphrase-protected file. Restore accepts files up to 100 MB. The shared demo is public to anyone using this browser profile.
