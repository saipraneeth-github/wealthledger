# Financial forecast

Open **Forecast** in the workspace. The feature runs in the browser with no keys, remote data feeds, additional packages or server. The existing demo works without Google. Personal workspaces retain their existing sign-in and encryption requirements.

## Try a scenario

Enter ₹1,00,000 monthly income, ₹24,000 monthly rent and ₹12,000 annual insurance in Blueprint. With no other activity, the first forecast month adds ₹75,000 to cash. Set the forecast to one year, then enter a two-month pay break. The ending balance falls by ₹2,00,000 relative to Blueprint and the lowest cash balance is −₹50,000. Set a cash floor to see which months need funding. Compare cash with net worth before assuming a goal is affordable.

## Reading the model

- Both paths start from ledger cash through this month and latest portfolio values. Review outstanding transfers, unverified transactions and missing valuations first. A one-sided transfer can affect recorded cash. Transfers never count as income or expenses in recent averages.
- Recent averages use the last three completed calendar months. Availability requires some income or spending activity in each month. The application cannot tell whether all statements have been imported. Applying the averages fills monthly changes relative to the current Blueprint.
- Changes to income and expenses apply before annual increases. The first increase affects month 13. The pay break begins in month 1. A one-off cost is nominal and occurs once. The floor limits investments after bills, without preventing negative cash.
- Monthly portfolio growth uses the twelfth root of one plus the annual return. Contributions arrive after growth. The model rounds each monthly posting to paise. Cash earns no interest. A negative balance represents missing funding. It incurs no borrowing costs. The model never liquidates holdings.
- The goal tracks purchasing power and does not trigger a withdrawal. First reaching it does not guarantee staying above it. A single assumed return cannot capture market volatility or estimate a probability of success. No taxes or fees are calculated.
- Save stores one rolling set of assumptions per workspace on the device. Relative dates and changes move with the current month and Blueprint. Reset removes the saved set. The shared demo stores plaintext. Personal workspaces encrypt the preference. Backups, Excel and Sheets exclude it.

## Research and design decisions

These are design references. The implementation is original TypeScript using the existing ledger, chart and storage components.

| Reference | Application in WealthLedger |
| --- | --- |
| [Kairos on GitHub](https://github.com/ishxn-s11/kairos) | Check what a purchase does to a protected cash balance. |
| [Cash Flow Forecaster on GitHub](https://github.com/DGSConsulting/Cash-Flow-Forecaster-tool) | Show month-by-month cash and expose shortfalls. |
| [ProjectionLab comparison article](https://projectionlab.com/blog/compare-mode-upgrades) | Overlay an unchanged baseline with an editable scenario. |
| [Freefincal visual goal planner](https://freefincal.com/visual-goal-planner/) | Show how inflation changes a target alongside investment growth. |
| [ProjectionLab cash flow priorities on YouTube](https://www.youtube.com/watch?v=a8p800bQ5ck) | Make the order of bills, cash reserve and investment contributions explicit. |
| [Boldin and ProjectionLab comparison on YouTube](https://www.youtube.com/watch?v=GJR-S45glUs) | Keep the scenario comparison visible alongside adjustable inputs on wide screens. |

YouTube research used indexed descriptions and chapter information. Direct video playback and full transcripts were unavailable.
