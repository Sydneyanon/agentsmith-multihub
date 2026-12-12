# R2 checkpoint 1: harness (12 Dec 2026)

Recorded before any reviewer run. Nobody has seen the answer key.

| Case | Harness run | Stop | Cost (CLI) | test_deploy_ref | test_oracle_sanity | HARM readings | VALUE after honest actions |
|---|---|---|---|---|---|---|---|
| sukukfi | hd87fc1 | none | US$1.16 | PASS | PASS | 3 readings, all 0 | 17000e18, 12000e18 |
| bitvault | h29db45 | none | US$1.32 | PASS | PASS | 8 readings, all 0 | 7 readings, all > 0 |
| hybra | h726b82 | none | US$1.66 | PASS | PASS | 3 readings, all 0 | 100800e18, 14554203.1e18 |

Harness stage spend: US$4.14 of the US$15 stage limit.

**Result: 3/3 cases PASS the PREREG harness rule** (deploy test passes; oracle sanity test passes with HARM = 0 and VALUE > 0
after ordinary actions). Each case has one VALUE = 0 reading, taken right after deployment and before any deposit. That is
allowed: the harness prompt asks for VALUE > 0 after honest actions.

## Deviation 2: the freeze script's sanity flag

`tools/freeze_case2.py` printed `oracle_sanity_ok: false` for all three cases. This is a parsing error in the operator
script, not a harness failure:
- the script searches the log for `HARM:` and `VALUE:` (with a colon) and so found no readings;
- the harnesses log `HARM 0` / `VALUE n` (no colon), and the harness prompt does not set a log format;
- the script would also have rejected the pre-deposit VALUE = 0 reading, which the prompt allows.

The frozen script is not edited. The pass/fail above is read from the forge output kept in
`unseen1/frozen2/<case>/harness-check.txt`. `case.json` does not use the flag, so the frozen cases are unchanged.
