# RE-PRECISION pre-registration: candidate `re-precision/1` (fewer reentrancy false alarms, no lost catches)

Written 2026-12-06, before any candidate number is computed. Committed and pushed before the measurement run. **Development data
only.** A PASS makes `re-precision/1` a candidate for the lead's sealed check. It is never a promotion: the live engines, the class
map (`apps/api/src/library/classes.ts`, `apps/api/src/engine/capabilities.ts`) and the Structural specialists stay byte-identical.
Results are new files in this folder; a FAIL is kept.

## 1. Diagnosis (done before this plan; no candidate-vs-label number)

Input: the 23 recovered contracts of Q-018 engines-23 (`eval/brief/Q-018/engines-23-result.md`; none documented as reentrancy), run
again through the incumbent runners with full detector and finding detail (`diagnosis/raw-23.json`, ids in `diagnosis-ids.json`).
The classes raised match the Q-018 run on all 23 files. The engine code was also read: `analysis/solidity/specialists.ts`
(`reentrancy`), `analysis/solidity/trace.ts` (`call`, `lowCall`, `typeOf`, `targetTaint`) and `engine/capabilities.ts`
(`SLITHER_DETECTOR_CLASS`).

**Slither (reentrancy on 19 of 23).** Every one of Slither's five reentrancy detectors maps to the class `reentrancy`. Files per
detector: `reentrancy-events` 14, `reentrancy-no-eth` 12, `reentrancy-benign` 10, `reentrancy-eth` 4, `reentrancy-unlimited-gas` 2.
Five files carry only benign, events or unlimited-gas detections, so their whole reentrancy flag rests on detectors that Slither
itself rates low-impact or informational:
- `reentrancy-events`: only an event is emitted after the call;
- `reentrancy-benign`: a state write after the call that Slither does not consider exploitable;
- `reentrancy-unlimited-gas`: `transfer`/`send` with the 2300-gas stipend.

The `reentrancy-eth`/`-no-eth` detections that remain fall into three groups:
- calls to trusted, fixed components: immutable or owner-set addresses such as a security module, an oracle, the protocol's own
  token or its core contract;
- token transfers inside AMM pools;
- functions behind a custom mutex modifier. Uniswap-style `lock` and Balancer `_lock_` are examples: Slither recognises only a
  modifier literally named `nonReentrant` with its own semantics.

N-13 already showed the last point on fixed twins: `reentrancy-eth` fires on 27 of 28 RE-GUARD fixed twins (a mutex modifier was
added), and `reentrancy-unlimited-gas` on 24 of 24 RE-TRANSFER fixed twins (`call.value` replaced by `transfer`).

**Structural (reentrancy on 12 of 23; 50 findings).** The rule is: an external call whose target is tainted by a parameter or by
`msg.sender`, no lock held, and a later write to a state variable that was read before the call. The dominant failure mode is a
tracer mis-modelling, not a design choice. `using SafeMath for uint256` calls are parsed as typed external calls on their receiver:
- `_balances[account].add(amount)` and `_allowances[owner][spender].sub(x)`, and in one case a local `uint` (`srcRepOld.sub(...)`);
- the receiver's root (`account`, `spender`) is a parameter, so the "target" is marked attacker-controlled;
- the next write to `_balances` or `_allowances` then completes the pattern.

ERC20 `transfer`, `transferFrom`, `increaseAllowance`, `decreaseAllowance`, `mint` and `burn` are flagged this way on most of the 12
files; about 37 of the 50 findings have such a receiver. The parser skips `using ... for` directives (`parser.ts`), and `typeOf` returns
no type for an indexed mapping value, so the call is not recognised as a library call. The remaining findings are typed calls on
contract receivers: ERC777 hooks, `IERC20(param)` tokens, routers and pools. They are left to the incumbent rule.

## 2. Candidate `re-precision/1` (one candidate, two filter parts; new files only)

Code: `apps/api/src/analysis/solidity/re-precision-candidate.ts` (unit tests beside it). It is a deterministic FILTER over the
incumbent engines' own reentrancy output, so it can only remove a reentrancy flag, never add one. No per-contract tuning, lists or
thresholds.

**Slither part.** A Slither detection counts for library class `reentrancy` only if:
- **S1:** its detector is `reentrancy-eth` or `reentrancy-no-eth`; and
- **S2:** the function it names (its first `function` element, matched in the snapshot by contract and name) is not lock-protected.

A function is lock-protected when every definition found has a mutex engaged before its first external call: a guard that reads a
state variable V, followed by a write to V. This is the lock rule the Structural specialist already uses. A function that is not
found, or whose trace has no external call, is not judged locked, and the detection is kept.

**Structural part.** A Structural reentrancy finding counts only if the call at its `callLine` (the same function's trace, the same
call conditions as the incumbent) can hand control to its receiver. It is dropped when every matching call event is a typed member
call and either:
- **T1:** the receiver's known type is not an address or a contract: an elementary value type, an array, or a struct of the
  snapshot; or
- **T2:** the receiver's type is unknown, and the member name is declared as a function only in libraries of the snapshot (no
  contract, abstract contract or interface declares a function of that name).

Low-level calls and calls on address or contract receivers are always kept. A finding whose call cannot be found again is kept.

## 3. Universe (development only; `universe.json`, sha256 in `prereg.json`)

Built by `scripts/re-precision/universe.ts` with library store `/root/.cache/agentsmith-library`, the overnight recovered flat index
(`S/overnight/evidence-final-copy/recovered-run/flat-index.json`), and the N-13 mutation store (`S/mut3`, the store
`eval/brief/N-13/` was built from). Here `S` is the session scratchpad.

- **SmartBugs-curated:** all 143 library entries (vulnerable file).
- **Recovered contracts:** all 466 rows of the flat index (0 rows have an error), classed by their library entry's `class` (keyword
  rule `library-classes/2026-12-03`).
- **N-13 dev pairs:** the included RE-GUARD (30) and RE-TRANSFER (24) controls, vulnerable twin and fixed twin. The other N-13
  kinds are not reentrancy pairs and are not used.
- Files are identified by sha256. A file reached twice is one row: every N-13 vulnerable twin is its SmartBugs original (30
  distinct), and 20 recovered files sit under more than one entry.
- **Explicitly not any sealed set.** No held-out, blind, dev-pool or adjudication material is read.
- **Sealed exclusion check** (the `scripts/readiness.ts` / `brain/readiness.ts` reading): every file's sha256 is recomputed from
  its bytes and compared with every `*sha256` field of every pair in `eval/brief/Q-017/heldout-manifest.json` and
  `eval/brief/N-12/heldout-2-manifest.json` (70 distinct hashes). Matches are dropped and only their count is reported. **Count: 0
  of 623 files.**

Roles (from the classes of every entry the file belongs to):

| Role | Meaning | Files |
|---|---|---|
| positive | documented reentrancy (SmartBugs `reentrancy` 31, recovered reentrancy-class entries 29; includes all 30 N-13 vulnerable twins) | 60 |
| negative-library | a known class other than reentrancy (SmartBugs 112, recovered 290) | 402 |
| negative-fixed-twin | N-13 RE-GUARD and RE-TRANSFER fixed twins | 54 |
| unscored | recovered `unclassified`, or the same file under a reentrancy entry and a non-reentrancy entry | 107 |

## 4. Run (one run; incumbent and candidate from the same raw output)

1. `export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`, then `scripts/tools-image.sh verify` before and after
   (lock `f0bb47807d03…`).
2. `npx tsx scripts/re-precision/collect.mts eval/brief/RE-PRECISION/universe.json <raw.json> k/4` for k = 0..3, in parallel
   shards of the same file list, then merged. This runs the INCUMBENT Structural and Slither through the frozen brain-cycle runners
   (`structuralRaw`, `slitherRawRunner`), offline. No engine code is changed.
3. `npx tsx scripts/re-precision/score.ts eval/brief/RE-PRECISION/universe.json <raw.json> eval/brief/RE-PRECISION/diagnosis-ids.json eval/brief/RE-PRECISION`
   writes `result.json` and `raw/per-file.json`. `result.md` is written from them.

## 5. Metrics (per engine; unit = file; only files the engine analysed; paired)

- **Incumbent flag:** `outcomeOf(engine, "reentrancy", …)` is `detected` on the classes the engine raised.
- **Candidate flag:** at least one reentrancy finding or detection that `re-precision/1` keeps.

1. **Catches:** positives flagged (incumbent, candidate). **Lost catches:** positives flagged by the incumbent and not by the
   candidate.
2. **False alarms:** flagged negatives, reported for negative-library and negative-fixed-twin separately and combined.
3. **Precision:** catches / (catches + false alarms), on scored files (unscored files are excluded and their flags reported only).

## 6. Pass rule (frozen)

Each engine part (Structural, Slither) passes only if all of the following hold:

- **G, non-inferiority guard:** zero lost catches. This is stricter than engine-standing's margin; the margin is not used.
- **R, minimum false-alarm reduction:** false alarms removed on negatives (both kinds combined) >= max(5, ceil(25% of the
  incumbent's false alarms)), with no false alarm added.
- **M, significance:** exact two-sided McNemar on the paired negatives. Discordant counts: alarm only under the incumbent, alarm
  only under the candidate. Holm-corrected across the two parts; p_holm < 0.05. These are the `mcnemarExact` and `holm` of
  `scripts/loop/engine-standing.ts` (`claude/b11-loop` e54e2e1), copied verbatim into the scorer.
- **N1, beats the random-drop null:** the null removes the same number R of flags, uniformly at random, from the incumbent's
  flagged scored files: N flags, K of them catches. Its lost catches follow a hypergeometric distribution. The candidate beats
  it when P_null(lost <= candidate's lost) < 0.05, computed exactly. A seeded simulation (10,000 draws, seed 20261206) is
  reported beside it as a cross-check. With K = 0 the null cannot be beaten, and the part fails N1.
- **N2, beats the incumbent null:** candidate precision > incumbent precision, and candidate catches >= incumbent catches.

**The candidate PASSES only if both parts pass.** Each part's own verdict is reported beside the overall one.

**Sensitivity (descriptive, never the verdict):**
- the same table without the 23 diagnosis files;
- SmartBugs + N-13 only;
- recovered only.

## 7. Limits stated before the run

- Classes for recovered contracts come from a keyword rule (T3, unchecked), and recovered files are contract-level: a flag on a
  positive is not checked against the exploit's location.
- Mutation fixed twins are controls, not real fixes. S2 can, by design, remove a flag on cross-function reentrancy where the calling
  function is locked but another function is not. If that happens it shows as a lost catch only if such a file is a positive.
- The 23 diagnosis files are part of the universe. They shaped the candidate, so the sensitivity row without them is reported.
- Nothing here is graded on unseen material. Sentinel review and the sealed check are the lead's.
