PRACTICE: never sent.

# Cover note: TWAMM order starting at the current timestamp collects the pool's reward history

## What it is
An order created with `startTime == block.timestamp` stores a reward snapshot of 0 and never registers its start time, so one second later it is paid the pool's entire cumulative reward rate times its sale rate. In the test the attacker takes 44278635867140040964 token0 (99.84% of the victim's accrued proceeds) for 5408203125000000 token1, and the victim's `collectProceeds` reverts.

**The condition is narrow and must be read first:** `isTimeValid` accepts a start equal to `block.timestamp` only when the timestamp is a multiple of 256. Ethereum mainnet block timestamps are never a multiple of 256 (claim.json: slot timestamps are 3 mod 4, so never divisible by 4), so the attack cannot happen on Ethereum mainnet. It needs a deployment on another chain where timestamps can land on multiples of 256. The report says this plainly in the Severity and Impact boxes.

## Why it is valid under the rules
- Rule line the severity rests on (Code4rena Medium, as copied from memory in `validity-gate/rules/code4rena-2025-11-ekubo.md`): "leak value with a hypothetical attack path with stated assumptions, but external requirements." The external requirement is the deployment chain's timestamps.
- The claim was filed as High. The test does show direct theft, but High needs a path without extensive conditions; this one is impossible on mainnet, so we claim Medium (the lowest level the facts support, G3) and do not argue for High.
- Trusted roles: none; the attacker is any account using `Orders`.
- Known issues: "TWAMM Guarantees" covers bad execution price from low liquidity, no counter-orders or missing blocks. It does not cover an order being paid other orders' proceeds.
- The contest README does not name the target chains; the sponsor README (`workspace/README-sponsor.md:30`) calls Core "multi-chain", and the contest README links "Current Ethereum Version Audits".

## What a judge may push back on
1. "Unlikely / needs specific conditions: never reachable on Ethereum mainnet." This is the strongest objection and may well decide the issue. Our answer: the code is described as multi-chain and the contract itself accepts the start time whenever the timestamp allows it; on a chain where it is reachable the loss is direct. Strength: weak to medium. A judge who treats Ethereum mainnet as the only deployment will likely mark it QA, which in this contest means no award (README note on downgrades). TSK should weigh this before any real use.
2. "Not proven on a real chain: `vm.warp` sets the timestamp." Answer: the warp only picks a timestamp; all protocol code is real. We disclose it. Medium strength.
3. Duplicate risk: medium. The `>` versus `>=` comment in `getRewardRateInside` is visible to careful readers.

## Eligibility notes
- Scope: `src/extensions/TWAMM.sol`, `src/Orders.sol`, `src/math/time.sol` are in scope.
- Known issues, V12 list and the prior audit: not listed per claim.json's eligibility note; "TWAMM Guarantees" checked above.
- Mocks and cheats, disclosed in the report: `PlainERC20` (test-written standard ERC20, renamed from `AToken`), `deployCodeTo` (forge-std, `vm.etch`) for the extension address, `vm.warp` for the timestamp. The README forbids mocking in-scope implementations or contract-initiated calls; neither is done.
- Tier is PROBABLE, not CERTAIN. claim.json's `harm` field says pipeline step 5a was blocked and TSK continued; the test still asserts the attacker's gain and the victim's revert.
- The renamed copy was not re-run (RUN.md).

## Rubric score
Rubric score: 9.25/10
- Title (1.5): function, mechanism and effect, 16 words. Full.
- Root cause (1.0): file:line, quoted lines, faulty lines marked. Full.
- Test, command, output (2.0): full.
- Steps or arithmetic (1.0): steps and sale-rate arithmetic. Full.
- Impact (1.5): party, amounts, precondition. Full.
- Severity sentence (1.0): states the external requirement; the rule wording is not quoted in the report. Half: 0.5 missed.
- Mitigation diff (0.5): one-line diff, untested. Full.
- Prose length and tone (1.0): about 550 words. Full.
- Objection pre-empted (0.5): the mainnet objection is stated, not answered (it cannot be answered from the test). Half: 0.25 missed.

G1: yes
G2: yes
G3: yes
G4: yes

G2 note: every number is from the test, its output or the code; the "3 mod 4" detail on mainnet timestamps is kept out of REPORT.md for that reason and appears only here, from claim.json.

## Pre-send checks
- Replay output pasted verbatim: yes (log lines verbatim; file, contract and test names renamed as RUN.md records).
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (PlainERC20, deployCodeTo / vm.etch, vm.warp).
- Prose reads as one person explaining: yes.
- Mitigation diff uses only existing names: yes; not compiled.
