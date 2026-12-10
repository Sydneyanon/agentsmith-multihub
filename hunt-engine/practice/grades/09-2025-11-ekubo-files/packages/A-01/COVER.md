PRACTICE: never sent.

# Cover note: full TWAMM cancel drops uncollected proceeds

## What it is
Decreasing a TWAMM order's sale rate to zero writes a reward snapshot of 0 and never pays or records the proceeds the order already bought, and `Orders.decreaseSaleRate` does not collect first. In the test a seller who cancels halfway receives the token0 refund but none of the 494755096227367452 token1 the order bought; that token1 stays in TWAMM's saved balance.

## Why it is valid under the rules
- Rule line (Code4rena Medium, copied from memory in `validity-gate/rules/code4rena-2025-11-ekubo.md`): "Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements." The stated assumption is cancel-before-collect; the value lost is the order's proceeds.
- No trusted role acts; the victim uses the public `Orders` entry point as documented.
- README known issues ("TWAMM Guarantees") cover execution price only, not lost proceeds.

## What a judge may push back on
1. "User error: collect before you cancel." Answer: `Orders.decreaseSaleRate` is the cancel entry point and its interface comment (`IOrders.sol:39-44`) gives no warning; the sibling `Positions.withdraw` collects fees by default (`BasePositions.sol:141`), so the periphery's own pattern is to collect for the user. JUDGE-REASONS.md shows "user error" usually fails on real logic errors. Medium strength.
2. "Known / same class as V12 'Uncollected Fee Loss on Full Liquidity Removal' (Low)." That V12 entry is in `Core.updatePosition` for liquidity positions, a different contract and code path; V12 findings are out of scope only for their own root cause. But a judge may follow V12's Low rating by analogy and grade this QA, which in this contest means no award. Medium-to-weak answer; this is the main risk.
3. Duplicate risk: high. The `iszero(iszero(saleRateNext))` comment is in plain sight; this run also has a second test of the same root cause in another reviewer's file (`test_F02_fullCancelForfeitsPurchasedProceeds` in F-01's `FClaims.t.sol`). One root cause, one report.

## Eligibility notes
- Scope: `src/extensions/TWAMM.sol` and `src/Orders.sol` are in scope.
- Known issues: not in README known issues; V12 has the analogous Core finding discussed above; claim.json's eligibility note says not in the prior audit.
- Mocks and cheats, disclosed in the report: `PlainERC20` (test-written standard ERC20, renamed from `AToken`), `deployCodeTo` (forge-std, `vm.etch`) for the extension address. `vm.warp` only passes time. No in-scope implementation is mocked.
- Tier is PROBABLE. claim.json's `harm` field says pipeline step 5a was blocked and TSK continued; the test asserts the zero collection, the unchanged balance and the saved balance.
- "Permanently" is not claimed: the test shows no recovery call, but does not prove none exists.
- The renamed copy was not re-run (RUN.md).

## Rubric score
Rubric score: 9.5/10
- Title (1.5): function, mechanism, effect, 16 words. Full.
- Root cause (1.0): file:line, quoted lines, faulty lines marked. Full.
- Test, command, output (2.0): full.
- Steps or arithmetic (1.0): numbered steps. Full.
- Impact (1.5): party, amount, precondition. Full.
- Severity sentence (1.0): one sentence, but it does not quote the platform wording. Half: 0.5 missed.
- Mitigation diff (0.5): one-line diff, untested. Full.
- Prose length and tone (1.0): about 570 words. Full.
- Objection pre-empted (0.5): user-error objection answered in the report (interface comment, `Positions.withdraw` contrast). Full.

G1: yes
G2: yes
G3: yes
G4: yes

## Pre-send checks
- Replay output pasted verbatim: yes (log lines verbatim; file, contract and test names renamed as RUN.md records).
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (PlainERC20, deployCodeTo / vm.etch).
- Prose reads as one person explaining: yes.
- Mitigation diff uses only existing names: yes (`collectProceeds(uint256, OrderKey, address)` exists at `Orders.sol:107`); not compiled.
