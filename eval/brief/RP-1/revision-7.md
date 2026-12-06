# RP-1 revision 7 (Grok b06039ef #30, R11-R12)

The Sentinel changes only. prereg.md, cases.json and revisions 3 to 6 are unchanged.

- **R11.** Attempt code (test files and stubs) may not:
  - `return` a `.call`, `.send`, `.delegatecall` or `.staticcall` result (a helper that hands back the success flag);
  - use a low-level call or `.send` inside a `for (` (the R9 condition list is now `if`, `require`, `while`, `for`).
- **R12.** Tests (`sentinel-rp1.test.ts`, 26 tests): Grok's three probes (a helper returning `call`, a helper returning `send`, a `for` condition), each refused by the R9/R11 rules themselves; a plain `for` loop, the unused value send and GOOD still pass.
- **Dry run r8.** The r7 inputs, byte-identical, were run on the new Sentinel. Same outcomes:

| Case | Outcome | sentinel.json sha256 |
|---|---|---|
| dry-proven | PROVEN (machine) | e7b01ab1… |
| dry-setup-fails | NOT PROVEN | ee71e1f4… |
| dry-differential | DIFFERENTIAL REPRODUCTION | 01ad4408… |

`scripts/rp/sentinel-rp1.ts` sha256: 8e252e6c54cd7008a1fde241709131666a55578fbcf6404886703ffc7bab3828. Not pinned: Grok pins it (E4) on PASS.

Binding review checklist items 1–6 stand.
