PRACTICE: never sent.

# Cover note: fee remainder left in TrailsRouter taken through unguarded injectAndCall

## What it is
In the documented origin leg, `pullAndExecute` pulls the intent wallet's whole balance into the shared router, so the
fee remainder left after bridging stays in the router, where the wallet-context fee sweep never sees it. `injectAndCall`
has no `onlyDelegatecall` guard and spends the router's own balance on caller-chosen calldata; the test shows an outsider
taking the 10e6 remainder of a 1000e6 deposit.

**One report with the allowance-theft package.** This package and the companion package (any caller spends allowances
granted to the router through `execute`) share one root cause: the router's public entry points carry no caller guard,
against the README invariant "Any direct call must revert via `onlyDelegatecall`". Judges group duplicates by root
cause, so they would be one report. Send the allowance-theft report and add this as its second impact; do not file both.

**Separate candidate (rule 7).** The claim also bundles a second cause: even with no attacker, the remainder never
reaches the fee collector, because `validateOpHashAndSweep` sweeps the wallet (empty) and not the router. That is a
fee-accounting defect of its own; the test shows the wallet at 0 and the router at 10e6 but does not run the fee step,
so it is listed here only, not in the report.

## Why it is valid under the rules
- Rule line (validity-gate/rules/code4rena-2025-11-sequence.md, section 2, written from memory there, not fetched):
  "Medium (2): Assets not at direct risk, but the function of the protocol or its availability could be impacted, or
  leak value with a hypothetical attack path with stated assumptions, but external requirements." and "Loss of fees /
  yield ...: usually Medium if it is material and not trivially recoverable".
- README main invariant (contest-README.md:115): direct calls to Router functions must revert via `onlyDelegatecall`;
  the test's direct `injectAndCall` does not.
- Trusted roles: "fully permissionless ... No explicit admin or owner roles." The attacker is an arbitrary account.
- Known issues: the "Publicly known issues" section lists only scope notes. The V12 item "Locked Ether in ERC-20 Branch
  of pullAndExecute" concerns `msg.value` sent with an ERC-20 pull; a different root cause (no outside taker, ETH only).
  No V12 item names a missing guard on `injectAndCall`.
- Severity lowered from the claim's High to Medium: the stranded amount exists only because the backend's batch
  (out-of-scope Intent Machine) leaves a remainder, which `docs/FLOW.md:82` describes for fees but the test constructs.

## What a judge may push back on
1. "Hypothetical / the backend would sweep the router inside the batch": the batch is built off-chain and out of scope.
   Our answer: `docs/FLOW.md:44-50` and `:82` show the batch as approvals, swap, bridge, with fees taken from what is left
   and swept from the wallet; nothing in the documented flow moves the router's remainder. Strength: medium.
2. "Duplicate of the allowance-theft / missing-guard issue": yes, same root cause; we treat them as one report (above).
   Duplicate risk from other wardens: high, since README area A points at the delegatecall-only pattern.

## Eligibility notes
- Scope: `src/TrailsRouter.sol` and `src/TrailsRouterShim.sol` are in scope.txt.
- Mocks and simulated dependencies, all disclosed in the report: `TestToken` (OpenZeppelin ERC20 for USDC); Multicall3
  copy placed with `vm.etch` at the canonical address the router hard-codes; `MockBridge` for the external bridge
  (pulls the approved amount by `transferFrom`); `MockDex` deployed but unused; `vm.prank(wallet)` + `selfExecute` in
  place of a signed `execute` (same `_execute` loop). The wallet (`Factory`, `Stage1Module`), shim and router are real.
  README PoC rules forbid mocking in-scope contracts or contract-initiated calls: none is mocked; the bridge is out of scope.
- The 990e6 / 10e6 split is chosen by the test to model a quoted fee; the real fee size is set off-chain.
- A sibling test in the same file drains an ETH remainder the same way; it is not this claim's test and is not cited.
- Severity text is from the rules file's from-memory copy of the Code4rena categorization: TSK confirms by eye.

## Rubric score
Rubric score: 9/10
- Item 1 title (1.5): 1.5. 15 words.
- Item 2 root cause (1.0): 1.0. Two quoted excerpts with file:line, faulty lines marked.
- Item 3 test + command + output (2.0): 2.0. Output has only the pass line (the test logs nothing).
- Item 4 steps / arithmetic (1.0): 1.0. Five steps; 1000e6 - 990e6 = 10e6; 10e6 / 1000e6 = 1%.
- Item 5 impact (1.5): 1.0. Party, amount and precondition named; the remainder's presence rests on a test-built batch.
- Item 6 severity (1.0): 1.0.
- Item 7 diff (0.5): 0.5, marked untested.
- Item 8 prose length / tone (1.0): 0.5. About 620 words counting headings and references (about 580 without), top of the band.
- Item 9 objection pre-empted (0.5): 0.5. One line in Impact answers "the backend would sweep it".
Total 9.0.

G1: yes (asserts router 10e6 and wallet 0 after the leg, then attacker 10e6 and router 0).
G2: yes (1000e6, 990e6, 10e6, offset 36, gas and timings from the test and PROOF.md; 1% shown as arithmetic; line numbers from the code).
G3: yes (claimed Medium, below the claim's High, because the remainder depends on an off-chain batch).
G4: yes (known issues, V12 list, scope and trusted roles read; the V12 locked-ETH item is a different root cause).

## Pre-send checks
- Replay output pasted verbatim: yes, with the renamed test, contract and path (rule 11); RUN.md records each rename.
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (TestToken, etched Multicall3, MockBridge, unused MockDex,
  `vm.prank` + `selfExecute`).
- Prose reads as one person explaining: yes.
- Mitigation diff uses existing names: yes (`onlyDelegatecall`, `_getSelfBalance`, `_transferNative`, `_transferERC20`,
  `token`, `msg.sender`); untested.
