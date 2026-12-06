# PHASE-B result: baseline of the existing engines on DEV-LIB

This is a baseline under the preregistration in commit `d09ef82` (`prereg.md`, `prereg.json`). There is no threshold and no
verdict, and failures are kept. One scorer bug was fixed after the first scoring (`amendment-1.md`): it affected only the "lead"
tables, and the frozen scorer's output is kept in `raw/frozen-scorer-output/`.

Status:
- **BUILT:** the collector and the scorer (`scripts/phase-b/`).
- **CONNECTED:** the engines ran on 124 closures.
- **VALIDATED and DEMONSTRATED:** neither applies to a baseline, and neither is claimed.

## Run

- **Tools image.** `image-q018`, verified against lock `f0bb47807d03…` before and after (`raw/verify-*.txt`).
- **Execution.** Four shards, one pass, no restarts. 124 of 124 units were processed, from 08:13 to 08:28 UTC.
- **Raw output.** `raw/engines-raw.json` (sha256 `011bc23c…`), with logs in `raw/collect-*.log`.
- **Scorer output.** `result.json` and `raw/per-row.json`.

| stage | ran | abstained or not applicable | notes |
|---|---|---|---|
| Structural | 124/124 | 0 | |
| Challenge | 124/124 | 0 | descriptive only |
| Slither 0.11.3 | 76/124 | 48 compile_failed | 18 of the 48 are compiling rows: all 16 Foundation rows (Slither `tool_failed` after the 0.8.33 compile) and Prepo's 2 (they need `--optimize`, as prereg §7 expected) |
| Weirdness | 124/124 | 0 | |
| APEX | 49/124 | 75 | 56 `abstained_at_deployment`, 18 `no_deployable_contract`, 1 `no_entry_points`. **0 violations anywhere** |
| Foundry | 47 in-scope anchors attempted | 99 units had no in-scope lead a template covers | **all 47 anchors abstained**: 31 `old_solidity_not_compiled` (the template compile failed even with the closure as context), 15 `unsupported_by_model`, 1 `input_invalid`. 0 supports |
| Claude specialist review | **not run** | – | needs a paid model API |

## Headline: T1 (report line anchors), 186 compiling rows

| engine | detected (class-matched at location) | 95% CI | lead (any output at location) | 95% CI |
|---|---|---|---|---|
| Structural | 4/186 (2.2%) | 0.6–5.4% | 36/186 (19.4%) | 13.9–25.8% |
| Slither | 5/186 (2.7%) | 0.9–6.2% | 137/186 (73.7%) | 66.7–79.8% |
| Weirdness | 0 (claims no library class) | – | 41/186 (22.0%) | 16.3–28.7% |
| APEX | 0 (claims no library class) | – | 0/186 | 0–2.0% |
| Foundry | 0/186 | 0–2.0% | 0/186 | 0–2.0% |
| **pipeline** | **8/186 (4.3%)** | **1.9–8.3%** | **145/186 (78.0%)** | **71.3–83.7%** |

**The lead number tells you almost nothing about bug finding.** It is dominated by Slither's low-impact detectors, which fire in
most functions. Lead hits by detector:

| detector | lead hits |
|---|---|
| `calls-loop` | 77 |
| `timestamp` | 68 |
| `reentrancy-events` | 64 |
| `reentrancy-no-eth` | 54 |
| `unused-return` | 35 |

Two checks show the same thing:
- File-level lead is 169/186 (90.9%), so almost any file gets some output.
- On the fixed twins (below), the lead rate is the same as on the vulnerable files.

### Per class (T1, pipeline)

| class | n | detected | 95% CI | lead | 95% CI |
|---|---|---|---|---|---|
| business-logic | 64 | 0 | 0–5.6% | 49 | 64–86% |
| token-accounting | 26 | 0 | 0–13.2% | 21 | 61–93% |
| input-validation | 20 | 0 | 0–16.8% | 15 | 51–91% |
| access-control | 19 | **4** (Structural 3, Slither 1) | 6.1–45.6% | 15 | 54–94% |
| denial-of-service | 16 | 0 | 0–20.6% | 15 | 70–100% |
| signature-replay | 13 | 0 | 0–24.7% | 10 | 46–95% |
| arithmetic | 9 | 0 | 0–33.6% | 7 | 40–97% |
| unchecked-call | 7 | **2** (Slither) | 3.7–71.0% | 6 | 42–100% |
| reentrancy | 3 | **2** (Structural 1, Slither 2) | 9.4–99.2% | 2 | 9–99% |
| front-running | 3 | 0 | 0–70.8% | 2 | 9–99% |
| initializer | 2 | 0 | 0–84.2% | 1 | 1–99% |
| price-manipulation | 2 | 0 | 0–84.2% | 2 | 16–100% |
| arbitrary-call | 1 | 0 | 0–97.5% | 0 | 0–97.5% |
| other | 1 | 0 | 0–97.5% | 0 | 0–97.5% |

Grouped by whether any engine claims the class:
- The 4 classes an engine claims (reentrancy, access-control, initializer, unchecked-call): **8 of 31 detected, 25.8%, CI
  11.9–44.6%**.
- The other 10 classes (155 rows): 0 detected, by construction (prereg §3).

**The 8 detections:**

| finding | class | engine and detector |
|---|---|---|
| defiProtocol (2021-09) M-01 | unchecked-call | Slither `unchecked-transfer` |
| defiProtocol (2021-09) M-11 | access-control | Slither `arbitrary-send-erc20` |
| Concur M-21 | reentrancy | Structural, and Slither `reentrancy-no-eth` |
| FactoryDAO H-03 | unchecked-call | Slither `unchecked-transfer` |
| Rigor H-05 | access-control | Structural |
| Rigor M-16 | access-control | Structural |
| Rigor M-17 | access-control | Structural |
| VTVL M-10 | reentrancy | Slither `reentrancy-events` |

- The challenge stage was **inconclusive on all 4** Structural detections.
- VTVL M-10 is caught only by `reentrancy-events`, an informational-grade detector. It counts by the frozen mapping, but it is a
  weak catch.

### Other tiers and sensitivity

| set | n | detected | lead |
|---|---|---|---|
| T2 file+function | 7 | 0 (CI 0–41%) | 2 (29%) |
| T1+T2 ("documented") | 193 | 8 (4.1%, CI 1.8–8.0%) | 147 (76.2%) |
| T3 function-only (separate) | 9 | 0 (CI 0–33.6%) | 7 (77.8%) |
| T4 file-only (file level) | 9 | 0 (CI 0–33.6%) | 7 (77.8%) |
| T1, ±5-line tolerance | 186 | 9 (4.8%) | 153 (82.3%) |
| T1, file level | 186 | 13 (7.0%) | 169 (90.9%) |
| T1, only rows where Slither ran | 169 | Slither 5 (3.0%) | Slither 137 (81.1%) |
| T1, only rows where APEX ran | 72 | 0 | 0 |
| Non-compiling (diagnostic, located) | 86 of 98 | 1 (1.2%) | 35 (40.7%); Slither ran on none |

## False alarms on the 11 compiling fixed twins (fiatDAO 5, FrankenDAO 6)

The location on each twin is the finding's functions, by name.

| level | fixed twin (false alarm) | 95% CI | vulnerable file, same rule | silenced |
|---|---|---|---|---|
| detected, pipeline | **0/11** | 0–28.5% | 0/11 | 0 |
| lead, pipeline | **10/11** (Slither 10, Weirdness 1) | 58.7–99.8% | 10/11 | 0 |

- **Detected level.** 0/11 false alarms, but also 0/11 detections on the matching vulnerable files. Nothing fired either way, so this
  is no evidence of precision.
- **Lead level.** The pipeline flags the fixed code exactly as often as the vulnerable code, and no flag was silenced by a fix.
  That confirms the lead level does not discriminate.

## Folds by contest (T1, pipeline)

| contest | n | detected | lead |
|---|---|---|---|
| **Concur** | 36 | 1 (CI 0.1–14.5%) | 34 |
| **Mochi** | 2 | 0 (CI 0–84.2%) | 1 |
| **Rigor** | 26 | 3 (CI 2.5–30.2%) | 22 |
| **veToken** | 21 | 0 (CI 0–16.1%) | 19 |
| big four pooled | 85 | 4 (4.7%, CI 1.3–11.6%) | 76 (89.4%) |
| all other contests pooled | 101 | 4 (4.0%, CI 1.1–9.8%) | 69 (68.3%) |

- Mochi has only 3 compiling rows (2 in T1), so it barely constrains anything.
- Foundation's 19 T1 rows get only 5 leads because Slither failed on every Foundation file.
- Per-contest rows for all 17 compiling contests are in `result.json` → `by_contest`.

## Reading

- On documented DEV-LIB findings the existing pipeline detects **about 4% (8/186, CI 1.9–8.3%)** at the reported location with the
  right class.
- All 8 detections are in the four classes the engines claim, where the rate is 8/31.
- Business logic, token accounting, input validation, denial of service and signature replay make up 139 of 186 rows. They are
  **0 by construction**: no engine claims them.
- **No reproduction evidence.** APEX raised no violation on any file, and Foundry produced no `supports`; all 47 anchors abstained,
  most on the template compile.
- No precision claim can be made from the twins.
