# WealthLedger development guide

Keep the app deployable as static files. Keep the six Dexie stores compatible with their planned Google Sheets tabs. No backend, telemetry or external statement processing.

## Project memory and agents

Read [.codex/MEMORY.md](.codex/MEMORY.md) for current architecture and phase status. Update it after verified milestones without storing personal data or chat history.

When the user requests delegated review, choose ledger_reviewer for Dexie and accounting, privacy_reviewer for imports and sync, pwa_reviewer for offline and accessibility, or qa_reviewer for regression coverage. These are project-local, read-only reviewers.

## Selected ECC practices

These project-specific notes draw on five guides in [ECC](https://github.com/affaan-m/ECC/tree/4adeee6732a12d1540f49a4d50a38ce8c97f9a53). The pinned links are references. The app and local checks work without ECC installed.

### [Security review](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/security-review/SKILL.md)

- Parse bank files on the device. Validate file type, size and extracted fields before importing. Keep plaintext PDF passwords in memory only. Only the explicit opt-in encrypted locker may persist password ciphertext. Use synthetic examples in committed tests, logs and screenshots.
- Treat imported descriptions and sheet cells as untrusted text. Write literal strings for narrations in Excel and use RAW for Google Sheets user data. Test formula-like merchant names.
- Keep Google sync opt-in. Never embed a client secret in a static bundle. Exclude tokens, passwords and original files from sync and backups.

### [TypeScript patterns](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/typescript-patterns/SKILL.md)

- Keep strict checking enabled. Narrow unknown import and restore data at runtime before constructing ledger records. Report invalid rows with their row numbers.
- Keep calculations independent of React. Test rupee amounts at paise precision, including annual budgets that do not divide evenly by twelve. Round at a documented boundary.
- Keep linked transaction, holding and investment log writes in one Dexie transaction. Test rollback and repeat imports.

### [Accessible forms](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/frontend-a11y/SKILL.md)

- Give each control a unique accessible name. Include the category or transaction context for repeated controls. Associate errors with their inputs.
- Check keyboard navigation, visible focus, Escape dismissal and return of focus after dialogs. Accompany chart colours with text and values.

### [End-to-end tests](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/e2e-testing/SKILL.md)

- Use isolated browser profiles with synthetic data. Prefer Playwright role and label locators and wait for observable save states.
- For blueprint changes, enter ₹1,00,000 income, ₹24,000 monthly rent and ₹12,000 annual insurance. Expect ₹75,000 surplus after an offline reload. Check desktop and 360px widths.
- When import is available, preview and import a fixture twice. Verify unchanged transaction count and totals on the second pass. Verify self-transfers do not inflate expenses.

### [Verification loop](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/verification-loop/SKILL.md)

Run `npm run verify` for Vitest, strict TypeScript and the production PWA build. Browser checks are separate. For offline changes, use `npm run preview`, wait for service worker activation and test offline reload. Report which checks ran and any remaining gaps.
