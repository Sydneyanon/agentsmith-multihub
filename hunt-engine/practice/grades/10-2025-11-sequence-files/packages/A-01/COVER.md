PRACTICE: never sent.

# Cover note: TrailsRouter multicall entry points callable directly (allowance theft)

## What it is
`TrailsRouter.execute` (and `pullAndExecute` / `pullAmountAndExecute`) lack the `onlyDelegatecall` guard and delegatecall
Multicall3 in the router's own context, so any caller can make the router `transferFrom` tokens out of anyone who approved
it. The test shows an outsider taking a user's full 1000e6 approved balance with one `execute` call.

**One report with the stranded-funds package.** This package and the companion package on funds left in the router
(drained through `injectAndCall`) share one root cause: the router's public entry points carry no caller guard, against
the README invariant. Judges group duplicates by root cause, so they would be one report; send this one (the stronger,
direct-theft impact) and fold the stranded-funds case in as a second impact of the same missing guard.

## Why it is valid under the rules
- Rule line (validity-gate/rules/code4rena-2025-11-sequence.md, section 2, Code4rena categorization, written from memory
  there and not fetched): "High (3): Assets can be stolen/lost/compromised directly (or indirectly if there is a valid
  attack path that does not have hand-wavy hypotheticals)."
- README main invariant (contest-README.md:115): "Router/RouterShim functions **execute only via `delegatecall`** from a
  Sequence v3 wallet context. Any direct call must revert via `onlyDelegatecall`." The test is a direct call that does
  not revert. Areas of concern A (contest-README.md:94) asks wardens to probe exactly this.
- Trusted roles (contest-README.md, "All trusted roles"): "fully permissionless ... No explicit admin or owner roles."
  The attacker is an arbitrary account; no trusted role acts.
- Known issues: the "Publicly known issues" section lists only scope notes. V12 list (workspace copy) has five items:
  zero-address, fee-on-transfer (two), locked ETH in `pullAndExecute`'s ERC-20 branch, transfer-failure DoS. None names
  a missing caller guard or allowance theft.

## What a judge may push back on
1. "Unlikely / needs specific conditions" (JUDGE-REASONS table 1, the commonest argument): no allowance to the router
   sits at rest in the documented shim flow, because the wallet approves and the pull consumes it in one batch. Our
   answer: the interface itself documents "Requires prior approval to this router" (ITrailsRouter.sol:46, :56), the
   functions are public, and any approval larger than the pull leaves a standing allowance. Strength: medium. This is the
   likeliest reason for a High -> Medium downgrade; Medium is still paid in this contest (only a downgrade to QA is
   ineligible).
2. "User error to approve a router" / design: answered in the report with the interface lines. Strength: good, since
   the README invariant states direct calls must revert.
- Duplicate risk: high. The README points wardens at the delegatecall-only pattern, so many wardens will file the missing
  guard. Selection among them is partly luck (REPORT-STYLE R10).

## Eligibility notes
- Scope: `src/TrailsRouter.sol` and `src/TrailsRouterShim.sol` are in scope.txt.
- Mocks and simulated dependencies, all disclosed in the report: `TestToken` (OpenZeppelin ERC20 standing in for USDC);
  Multicall3 copy placed with `vm.etch` at the canonical address the router hard-codes; `MockBridge` and `MockDex`
  deployed in the base `setUp` but not used by this test. The README PoC rules forbid mocking in-scope contracts or
  contract-initiated calls; the router is real and no call is mocked. The etched Multicall3 is an out-of-scope
  dependency at its real address; a judge may ask for a fork test against the deployed Multicall3.
- PoC location: the README asks PoCs to sit in the repo's test suite; RUN.md gives the path under `test/`.
- Severity text is from the rules file's from-memory copy of the Code4rena categorization: TSK confirms by eye.

## Rubric score
Rubric score: 9/10
- Item 1 title (1.5): 1.5. 15 words, function + mechanism + effect.
- Item 2 root cause (1.0): 1.0. file:line, 6 quoted lines, faulty lines marked.
- Item 3 test + command + output (2.0): 2.0. Output has only the pass line (the test logs nothing).
- Item 4 steps / arithmetic (1.0): 1.0. Four numbered steps; 1000e6 / 1000e6 = 100%.
- Item 5 impact (1.5): 1.0. Party, amount and precondition named, but the precondition (allowance at rest) is argued
  from the interface text, not shown arising in the documented flow.
- Item 6 severity (1.0): 1.0.
- Item 7 diff (0.5): 0.5, marked untested.
- Item 8 prose length / tone (1.0): 0.5. About 590 words with headings and references, at the top of the band.
- Item 9 objection pre-empted (0.5): 0.5 (user-error line in Impact).
Total 9.0.

G1: yes (the test asserts the attacker holds 1000e6 and the user 0).
G2: yes (1000e6, gas and timings from the test and PROOF.md; 100% shown as 1000e6 / 1000e6; addresses and line numbers from the code).
G3: yes (High rests on a direct transfer of the approver's tokens; the only condition is an allowance, which the interface requires; a Medium downgrade on likelihood is possible and is flagged above).
G4: yes (known issues, V12 list, scope and trusted roles read; none covers it).

## Pre-send checks
- Replay output pasted verbatim: yes, with the renamed test, contract and path (rule 11); RUN.md records each rename and
  notes the gas figure is from the run under the old name.
- No internal test name, claim id or reviewer letter in REPORT.md: yes.
- Every mock or cheat named with the real behaviour: yes (TestToken, etched Multicall3, unused MockBridge / MockDex).
- Prose reads as one person explaining: yes.
- Mitigation diff uses existing names: yes (`onlyDelegatecall`, `ROUTER`, `forwardData`); untested. It changes the shim
  flow (the pull variants no longer fit the wallet context), which the report says.
