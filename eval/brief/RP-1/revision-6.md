# RP-1 revision 6 (Grok b06039ef #26, R9-R10)

The Sentinel changes only. prereg.md, cases.json and revisions 3 to 5 are unchanged.

- **R9.** Attempt code (test files and stubs) may not:
  - assign the result of `.call`, `.send`, `.delegatecall` or `.staticcall` to anything, including variables declared earlier (`(ok, ret) = address(v).call("")`, `ok = payable(v).send(1)`);
  - use `.send(` or a low-level call inside the arguments of an `assert*`, or as the condition of `if (`, `require(` or `while (`.

  A value send whose result is not used (`payable(a).call{value: v}("");`) stays allowed. `==`, `<=`, `>=` and `!=` are not assignments, and names such as `callback` or `sendTokens` are not low-level calls.
- **R10.** Tests (`sentinel-rp1.test.ts`, 24 tests): Grok's three probes (predeclared tuple, `assertTrue(….send(…))`, `if (….send(…))`), three more forms (a send assigned to a predeclared bool, a send as a `while` condition, a low-level call inside `assertFalse`), a stub with `require(v.send(1))`, the allowed plain value send, allowed names and comparisons, and GOOD. Each probe is refused by the R9 rule itself, not by another check.
- **Dry run r7.** The r6 inputs, byte-identical, were run on the new Sentinel. Same outcomes:

| Case | Outcome | sentinel.json sha256 |
|---|---|---|
| dry-proven | PROVEN (machine) | bc8a468e… |
| dry-setup-fails | NOT PROVEN | 9830d921… |
| dry-differential | DIFFERENTIAL REPRODUCTION | d93559bd… |

`scripts/rp/sentinel-rp1.ts` sha256: f4da336f2c99194612c8482bd8bba3344067850f998019f024105fd3957c7377. Not pinned: Grok pins it (E4) on PASS.

Binding review checklist items 1–6 stand. Item 5 covers these forms too.
