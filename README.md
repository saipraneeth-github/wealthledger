# WealthLedger

**Plan your monthly budget, reconcile bank statements and see how today’s decisions could change your future net worth.** WealthLedger is an offline-first personal finance app for Indian rupees. It works on phones and computers.

[**Open WealthLedger**](https://saipraneeth-github.github.io/wealthledger/) · [Install the app](docs/Guide.md#installation) · [Step-by-step guide](docs/Guide.md#try-a-sample-budget) · [Forecast examples](docs/Forecast.md)

Choose **Open demo workspace** to try it without a Google account or API key. Use fictional data in the shared, unencrypted demo.

## Where does ₹1,00,000 a month go?

This example shows how WealthLedger turns an annual bill and a monthly investment target into a cash plan. All figures are fictional.

| Monthly plan | Amount | Share of income |
| --- | ---: | ---: |
| Take-home income | ₹1,00,000 | 100% |
| Rent | ₹24,000 | 24% |
| Insurance set aside for a ₹12,000 annual premium | ₹1,000 | 1% |
| Monthly investment (SIP) | ₹15,000 | 15% |
| **Cash left after expenses and investments** | **₹60,000** | **60%** |

**Why is the savings rate 75% when only 60% remains in cash?** The ₹15,000 investment is still part of your wealth. With this plan unchanged for 12 months, you would add ₹7,20,000 in cash and ₹1,80,000 in investments before returns.

**What if you miss two paychecks?** With a zero investment return and all other assumptions unchanged, year-end net worth falls by ₹2,00,000 compared with the original plan. [Try this scenario](docs/Guide.md#try-a-sample-budget) to see when cash runs low and which investment contributions get reduced.

## What you can track

| Question | Where to look |
| --- | --- |
| Am I spending more than planned? | **Dashboard** compares actual spending by category with your budget and shows savings rate, budget adherence and 12 months of cash flow. |
| How much should I set aside for bills? | **Blueprint** combines monthly expenses, quarterly and annual bills, and investment targets into a monthly plan. |
| What do I own and owe? | **Accounts** tracks bank balances, wallets and credit card debt. |
| Where did a payment go? | **Transactions** previews statements, flags likely duplicates and remembers merchant rules. Self-transfers stay out of spending totals. |
| How are my investments doing? | **Portfolio** compares invested capital with manually updated market values and shows gains, losses and net worth over time. |
| Can I afford a purchase or a career break? | **Forecast** compares two paths over 1–50 years. Explore inflation, income changes, cash reserves, goals and purchasing power. Projections depend on your assumptions. |

## Your data

- **3 import formats** — CSV, XLSX and text-based PDF. Files are parsed on your device. The limit is 10 MB per file and 300 pages per PDF.
- **4 Excel reports** — summary, plan versus actual, transactions and investments. Use a JSON backup to restore your ledger.
- **6 ledger tables** — accounts, budgets, transactions, categorization rules, investments and investment logs. Google Sheets sync is optional. Original statements, passwords and forecast settings stay out of sync.
- **Offline access** — load the app online once before going offline. Data is tied to your browser profile and site. [Back up your ledger](docs/Local-Protection.md#backup-and-restore) before clearing site data or moving devices.

> **Personal workspace preview** — Google sign-in and a device passphrase protect separate personal workspaces. Independent security review is pending. Use synthetic data during the preview. Read [setup and migration](docs/Google-Cloud-Setup.md) and [local protection and recovery](docs/Local-Protection.md) before getting started.

## For developers

WealthLedger is a static Vite, React and TypeScript app using Dexie and IndexedDB. It requires no application server. The forecast release passed 29 unit tests and four desktop and mobile Chrome checks covering forecasting and protected workspaces.

[Run locally](docs/Guide.md#local-development) · [Deploy](docs/Guide.md#deploy-a-static-copy) · [Browser test cases](tests/e2e/TEST_CASES.md) · [MIT license](LICENSE)
