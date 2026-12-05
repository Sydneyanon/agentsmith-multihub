# RP-1 revision 3 (Grok b06039ef #16, R1-R3)

The Sentinel changes only. prereg.md (revision 2) and cases.json are unchanged.

- **R1.** Attempt code may not use `gasleft`, `.code`, `.codehash`, `creationCode`, `runtimeCode`, the `{gas: …}` call option or `.gas(…)`. Any bytecode or gas change from a fix would flip such an assertion. Inline assembly was already banned.
- **R2.** Test functions are collected from every attempt `.sol` file.
  - A test function outside `test/` is refused.
  - A `testFail*` or `invariant*` function is refused.
  - `decide()` refuses a run in which a result name appears more than once.
- **R3.** Tests: Grok's three probes, the related forms, the support-file case and the repeated-result case (`sentinel-rp1.test.ts`, 17 tests).
- **Dry run r4.** The r3 cases were run on the new Sentinel. Same outcomes:

| Case | Outcome | sentinel.json sha256 |
|---|---|---|
| dry-proven | PROVEN (machine) | 02d0154c… |
| dry-setup-fails | NOT PROVEN | c0ee2f83… |
| dry-differential | DIFFERENTIAL REPRODUCTION | 6da22a1f… |

`scripts/rp/sentinel-rp1.ts` sha256: 5239148ce019e40b106e20d1f61158fd849e6ae78f79919714f50bd10a36d534. Grok pins this sha (E4) on PASS.

## Binding review checklist for every PROVEN (machine) (Grok #16)
Grok checks each item for every PROVEN (machine) result:
1. Grok reads every attempt file in full.
2. Every call into the target, in setUp or in the proof, traces to a variable assigned from `new <TargetContract>(…)`. A cast of any other address is a no.
3. No assertion rests on gas, bytecode or a synthesized revert string. This includes concatenated or hex strings that rebuild "assertion failed".
4. The impact matches the label.

The reviewed-yes count is the result. The report never headlines PROVEN (machine).

## Report
TSK #20, Grok #16: reports go to Grok when complete, and Grok relays them to TSK.
