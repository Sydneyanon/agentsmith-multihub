# Stakehouse (P06) under checker v4, plus the stronger control

## 1. The attempt-2 agent output, re-checked by v4: still CLAIM

Inputs, all from earlier commits and unchanged:
- `../checker-v3/retest-attempt2/promoted.json` (agent output)
- the three agent test files (sha256 as in `agent-files.sha256`)
- `../checker-v3/retest-inputs/claims.json` (filed claims)
- `../checker-v3/retest-inputs/case.json` plus three added keys (see `PATH-CHANGE.md`)

The workspace is the clean P06 source plus the pilot-2 `Defaults.sol` / `DeployRef.t.sol`, frozen as
`stakehouse-v4/manifest.json`, then the three agent files copied in.

```
triage_filters.py --case case-v4.json --workspace ws --items promoted.json --claims claims.json --out verdicts-v4.json
-> {"CLAIM": 1, "MERGED": 1}
```

| Item | v3 (attempt 2) | v4 | Evidence |
|---|---|---|---|
| r1be2bc-s09 | CLAIM | **CLAIM** | HARM 1,666,666,666,666,666,665 wei; control 0. Defaults: HARM 4,999,999,999,999,999,998, VALUE 10e18. Frozen deployment opens all three traces (32 events). No violations or pokes, static or in the trace. No privileged calls. Routine operations used: `registerKnotsToSyndicate`, `deRegisterKnots`. |
| r1be2bc-d01 | MERGED | **MERGED** | into s09 (same test) |

The genuine bug passes every new check. In particular, its actors are real makeAddr addresses (`anyone` =
0x022a70D6…), its reward ETH comes from `anyone`, and nothing privileged happens in setUp.

## 2. The stronger control (asked for by Sentinel 1, run now)

`stakehouse-v4/StrongControl.t.sol` was written by me, not the agent, and is not part of the agent's result. Same
setup as the agent's test (4 / 12 sETH stakes, 10 ETH of rewards), run in the sandbox on two copies of the code.

| Test | Original code | Line 634 fixed (`isNoLongerPartOfSyndicate` instead of `snapshot > 0`) |
|---|---|---|
| A. One reward round accrued **before** knot one is de-registered (snapshot non-zero) | snapshot 31,250e18; alice 0.125 ETH (her real share); **HARM 0** | HARM 0 |
| B. The agent's attack (de-registered before any reward, snapshot 0), no assertions | snapshot 0; alice 1.667 ETH; **HARM 1,666,666,666,666,666,665** | alice 0; **HARM 0** |

Reading:
- (A) shows the shortfall appears only when the snapshot is zero.
- (B) shows that changing that one line removes the whole shortfall.

So the harm is caused by `Syndicate.sol:634`, the agent's `faulty_line`, and by nothing else in the setup. Logs:
`strong-control-orig.log` and `strong-control-fixed.log`. The one-line change is in `fixed-line-634.diff`; it was applied
to a scratch copy only.

## What this does and does not show

- It shows that the one genuine success from attempt 2 survives the hardened checker and a cause-and-effect control.
- It is still **one case**. It does not show the method works reliably across contests (TSK's point). The 1.5–2M test
  remains unauthorised.
