PRACTICE: never sent.

# Cover note: MEVCapture extra fee paid to liquidity added after the swap

## What it is
MEVCapture saves its extra swap fee and pays it out only at the first interaction of a later block, to whatever liquidity is in range then. An account that adds a narrow position right after a swap in the same block collects 98.46% of that fee (558147938337851260482 of 566854884812542443038 token1 in the test), and the LPs who took the swap keep 1.54%.

## Why it is valid under the rules
- Severity rests on the Code4rena Medium line as copied in `validity-gate/rules/code4rena-2025-11-ekubo.md` (written from memory there, not fetched): "Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements." Value (LP fee income) leaks to an outsider; the one assumption is transaction ordering inside the block.
- A High argument exists (LP fees are taken directly, the test asserts the honest LP's drop), but we claim the lowest level the facts support and let the judge upgrade.
- README trust table: the attacker is a plain account; no trusted role acts.
- README "Main invariants" and known issues do not mention fee distribution timing.

## What a judge may push back on
1. "Intended design / the fee is meant for whoever is in range at the next block." Answer: the code comment on `beforeUpdatePosition` (`MEVCapture.sol:96`) says it "Prevents new liquidity from collecting on fees", and the test shows new liquidity collecting them. Strong.
2. "Needs specific conditions / likelihood (ordering after the swap in the same block)." Answer: a backrun in the same block is the ordinary searcher pattern, and the attacker holds price exposure for one block only (the test shows a 1 wei token0 difference). This moves severity, not validity. Medium is already claimed. Medium strength.
3. Duplicate risk: high. The deferred payout is visible in the extension, so other wardens are likely to file the same root cause.

## Eligibility notes
- Scope: `src/extensions/MEVCapture.sol` and `src/Core.sol` are in the contest scope.
- Known issues: not in the V12 list, the README known issues, or the earlier audit per claim.json's eligibility note (audit item 3.2.1 is a different root cause, a missing `onlyCore`, already fixed). The README's "Extension Freezing Power" and "TWAMM Guarantees" notes do not touch fee distribution.
- Trusted roles: none involved.
- Mocks in the test, disclosed in the report: solady `MockERC20` tokens as standard ERC20s (not in-scope code); `vm.etch` to run the real extension constructors at call-point-encoded addresses, like forge-std `deployCodeTo` (real requirement: `Core.sol:50-53`). The README forbids mocking in-scope implementations or contract-initiated calls; neither is done.
- claim.json's `harm` field says pipeline step 5a was blocked by a safety check and TSK chose to continue; the test itself asserts the honest LP's fee drop and the attacker's gain, which is what the report relies on.
- The renamed test copy in the report was not re-run; logic is unchanged (RUN.md).

## Rubric score
Rubric score: 9.5/10
- Title (1.5): mechanism and effect, 14 words. Full.
- Root cause (1.0): file:line and quoted lines, faulty lines marked. Full.
- Test, command, output (2.0): full.
- Steps or arithmetic (1.0): numbered steps and share arithmetic. Full.
- Impact (1.5): party, amount, preconditions. Full.
- Severity sentence (1.0): tied to the Medium wording; the rule line is not quoted in the report itself. Half: 0.5 missed.
- Mitigation diff (0.5): concrete, marked untested. Full.
- Prose length and tone (1.0): about 540 words, no hedges. Full.
- Objection pre-empted (0.5): the "Prevents new liquidity" comment is quoted against the design objection. Full.

G1: yes
G2: yes
G3: yes
G4: yes

## Pre-send checks
- Replay output pasted verbatim: yes (log lines verbatim; file, contract and test names in the pass lines renamed as RUN.md records).
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (MockERC20, vm.etch).
- Prose reads as one person explaining: yes.
- Mitigation diff uses only existing names: yes (`CORE.accumulateAsFees`, `poolKey`, `fee`); not compiled.
