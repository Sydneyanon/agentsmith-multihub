# N-10 confirmation and N-12 (a) exposure level

- `Entry` now has `confirmation {level: none | dataset | report | fix-commit | poc, evidence, by, note}` and `exposure_level: public | authored` (`apps/api/src/library/types.ts`). `isConfirmed()` follows the brief's rule: a report, fix commit or PoC, with evidence, from a source other than the dataset that supplied the label.
- `scripts/library/build.ts` fills both fields. `library/records/entries.json` was regenerated with `npm run brain:cycle -- --offline --state <scratch>/state.json` (`cycle.log`). The store's own state was not touched. Apart from the two new fields, the file is identical to before (checked by script).
- Counts per level:

  | Source | Entries | Exposure level | Confirmation |
  |---|---|---|---|
  | DeFiHackLabs | 919 | public | dataset |
  | SmartBugs-curated | 143 | public | dataset |
  | synthetic | 10 | authored | none |

  Confirmed: 0 of 1,072. A DeFiHackLabs PoC comes from the same source as the label, so it does not count.
- The Q-017 development pairs carry `report` and/or `fix-commit` evidence from the project itself (`eval/brief/Q-017/dev-pairs.json`). They join the library as their own source in a later step. The brief asks Grok to sample 10 confirmations from there.
- Test: `library.test.ts` "N-10 confirmation and N-12 (a) exposure level". The schema string stays `agentsmith-library-entry/1` because the fields are additive and optional in the type; existing test fixtures that build entries are unchanged.
