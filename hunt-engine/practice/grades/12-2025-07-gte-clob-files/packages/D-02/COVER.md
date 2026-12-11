PRACTICE: never sent.

# Cover note: floored quote on taker buys lets sliced fill orders pay makers half price (CLOB, Medium)

## What it is
Each match of a taker buy debits the taker, and credits the maker, `floor(base * price / baseSize)` quote atoms, and fill orders have no minimum size. On a 2-decimals quote market the test buys 9.95 tokens priced at 995 atoms for 500 atoms in 500 slices, and the maker receives 500 atoms.

## Why it is valid under the rules
- README, Areas of concern, Rounding / Overflows: "Any form of rounding / overflow with regards to order filling / order amendment that can result in someone erroneously receiving more tokens than they deserve is unacceptable." The taker receives base worth 995 atoms for 500.
- Severity line (C4 categorization, rules file section 2, written from memory, TSK to confirm on the C4 docs): Medium = "leak value with a hypothetical attack path with stated assumptions, but external requirements". The external requirements are a low-decimals quote token and cheap gas per fill.
- Known issues checked: "CLOB Fill Rounding" covers rounding of filled amounts down to the lot (base side, FOK dust); here `lotSizeInBase = 1`, so no lot rounding happens and the loss is the quote floor, a different line of code (`Book.sol:476`). That README section also invites issues where "severe loss or otherwise unintended consequence can be demonstrated". The amend transient-limit issue is unrelated. The 4naly3er report has only the `decimals()`-not-in-ERC20 note (L-3) near this code.
- Trusted roles: the only trusted action is `createMarket` by MARKET_CREATOR / owner ("Can create CLOB markets"), used as intended; `createMarket` accepts any decimals (`CLOBManager.sol:166-184`). The taker is an arbitrary account.

## What a judge may push back on
1. Impact too small / not profitable (JUDGE-REASONS "impact too small", "unlikely / needs specific conditions"). The benefit per slice is about one atom (0.99 atom), and the 6-decimals companion test measures 4,550,359 gas per 100 slices. On a USDC-like 6-decimals quote this is dust, and the report says so. It matters only for low-decimals quote tokens on a chain where one fill costs less than the value of one quote atom. The README does not name the deployment chain or list quote tokens, so a judge may call the 2-decimals market hypothetical and downgrade to QA. Answer strength: medium-weak. This is the main risk.
2. Known issue / design (the README's "CLOB Fill Rounding" section and the Zellic report's notes that `getQuoteTokenAmount` "can be rounded down to zero", answered by the `ZeroCostTrade` guard). Our answer: those cover zero-cost fills and lot rounding; the claim is the non-zero floor repeated by slicing, which the README's own invariant forbids. Strength: medium.
- Duplicate risk: high. Floor rounding in the taker's favour is an obvious target for many wardens; grouping would be by the `getQuoteTokenAmount` floor.

## Eligibility notes
- Scope: `CLOB.sol`, `types/Book.sol`, `AccountManager.sol`, `CLOBManager.sol` are all in scope.
- Test uses the contest's `PoCTestBase` (real AccountManager, CLOBManager, CLOB beacon proxy). The tokens are a test ERC20 (`DecimalsToken`) with a chosen `decimals()`; this is disclosed in the report with the real code that reads it (`CLOBManager.sol:174`). No `vm.etch`, `vm.mockCall` or `vm.store`. The test contract is the CLOBManager owner when it calls `createMarket`.
- Gas profitability is not shown by a test on a real chain; the report states it as a precondition.
- Separate candidate (not bundled, rule 7): on the same 2-decimals market the taker SELL fee floors to 0 for slices under 2000 atoms (`test_DS_feeFreeSlicesOnLowDecimalQuote` in the original test file), a fee-loss variant of the same slicing idea.
- Mitigation diff is untested; it uses `fullMulDivUp` (solady `FixedPointMathLib`, already `using ... for uint256` at `CLOB.sol:32`) and `ds.config().baseSize`.

## Rubric score
Rubric score: 9.5/10

- Title 1.5/1.5 (function + mechanism + effect, 14 words).
- Root cause 1/1 (file:line, quoted lines, faulty lines marked).
- Test + command + output 2/2.
- Steps / arithmetic 1/1 (`0.0199e18 * 100 / 1e18 = 1.99`, `500 * 0.0199 * 100 = 995`, `495 / 995 = 49.75%`).
- Impact 1/1.5: party, amount and preconditions named, but the profitability against gas is stated as a condition, not shown.
- Severity 1/1.
- Diff 0.5/0.5 (marked untested).
- Prose 1/1: 593 words, references and code excluded; no hedges or intensifiers.
- Objection pre-empted 0.5/0.5: one line in Impact separates the claim from the README's "CLOB Fill Rounding" known issue; the dust case is stated openly.

G1: yes
G2: yes
G3: yes
G4: yes

G3 note: Medium is the claim's level and the lowest H/M level; if the 2-decimals quote market is judged hypothetical the right level is QA, which is not paid. TSK decides.

## Pre-send checks
- Replay output pasted verbatim: yes (from the re-run of the renamed test; the logged values are identical to PROOF.md).
- No internal test names or claim ids in REPORT.md: yes.
- Every mock or stand-in named with the real behaviour: yes (`DecimalsToken`, `CLOBManager.sol:174`).
- Prose reads as one person explaining to a judge, no empty template boxes: yes.
- Mitigation diff uses only names that exist in the code: yes (`fullMulDivUp`, `ds.config()`, `Side.BUY`, `takerOrder.side`), not compiled.
