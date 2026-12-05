# RP-1 revision 5 (Grok b06039ef #22, R7-R8)

The Sentinel changes only. prereg.md, cases.json and revisions 3 and 4 are unchanged.

- **R7.** Attempt code may not use any of the following. Expected reverts use `expectRevert`.
  - `try` or `catch`;
  - `(bool x, …) = ….call/send/delegatecall/staticcall`;
  - `bool x = ….send/call`.

  This applies to test files and stubs alike. A value send whose result is not used (`payable(a).call{value: v}("");`) stays allowed.
- **R8.** Tests (`sentinel-rp1.test.ts`, 22 tests): Grok's three probes, two more flag forms, a stub that keeps the flag, the allowed plain value send, and GOOD.
- **Dry run r6.** The r5 inputs were run on the new Sentinel. Same outcomes:

| Case | Outcome | sentinel.json sha256 |
|---|---|---|
| dry-proven | PROVEN (machine) | 10b3576f… |
| dry-setup-fails | NOT PROVEN | 69fc0569… |
| dry-differential | DIFFERENTIAL REPRODUCTION | 182df94e… |

`scripts/rp/sentinel-rp1.ts` sha256: 809c4a4ee3c0b7e8890ad9d3799ae843022836577860cb57c2815e542b8726b0.

**Binding review checklist, added items (Grok #22):**
5. No assertion rests on a call's success or revert status (a try/catch outcome or a low-level ok flag).
6. No assertion rests on a constant, an immutable or a getter that the fix changed, or on any declaration. Static checks cannot decide this item: Grok's per-case review does. The report headlines reviewed-yes only.
