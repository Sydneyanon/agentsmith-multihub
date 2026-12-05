# RP-1 revision 4 (Grok b06039ef #19, R4-R6)

The Sentinel changes only. prereg.md, cases.json and revision-3.md are unchanged.

- **R4.** Attempt code may not use any of the following, because they rest on declarations that any fix flips:
  - a `salt:` option on a `new` expression (a CREATE2 address);
  - `computeCreate2Address`;
  - `interfaceId`;
  - `.selector` inside an assert*'s arguments. `expectRevert(X.selector)` stays allowed.
- **R5.**
  - No `revert` or `require` in test/ files: tests assert with assert*.
  - In other attempt files (stubs), a require/revert message may only be a plain string literal: no escapes, no concatenation, no `hex`/`unicode` literal, and no "assert" or "fail" in it (case-insensitive).
  - A custom error whose name contains assert or fail is refused.
- **R6.** Tests (`sentinel-rp1.test.ts`, 20 tests):
  - Grok's four probes: CREATE2 with value and salt, interfaceId, a selector assertion, and the concat revert;
  - stub refusals and allowances;
  - GOOD still passes.
- **Dry run r5.** The r4 inputs were run on the new Sentinel. Same outcomes:

| Case | Outcome | sentinel.json sha256 |
|---|---|---|
| dry-proven | PROVEN (machine) | 21a7aa20… |
| dry-setup-fails | NOT PROVEN | 6c9aa4ef… |
| dry-differential | DIFFERENTIAL REPRODUCTION | ce8a2efa… |

`scripts/rp/sentinel-rp1.ts` sha256: 14d255f646279ea3720764d8974641bd6ced78fe4cafb1fd76a4336adf18425c. Grok pins this sha (E4) on PASS.

**Review checklist, item 3 (extended, Grok #19):** no assertion rests on gas, bytecode, a synthesized revert string, or a declaration (selector, interface id, CREATE2 address).
