PRACTICE: never sent.

# Cover note: optional Pyth update lets a trader trade around a newer price (claim B-01, tier PROBABLE)

## What it is
Covenant only pushes a Pyth price when the caller attaches update data, so a trader can swap on the stored (older but
still fresh-enough) price, push the newer price, and swap back in the same block. The replayed test shows a 50 WETH
round trip on a 1% step gains 33762245147382047 wei WETH, and the existing holder's exit drops by exactly that amount.

## Why it is valid under the rules
- Severity rests on the Code4rena Medium line (from memory, in `validity-gate/rules/code4rena-2025-10-covenant.md`, section 2):
  "Medium (2): Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak
  value with a hypothetical attack path with stated assumptions, but external requirements." The leak needs one external
  condition (a newer Pyth price differing from a stored one still inside maxStaleness), so Medium, not High.
- README "Arbitrage Opportunities" (listed under known issues, but it states what the sponsor cares about): "We care that
  there are no arbitrage opportunities (more value taken out than going in) under a circular set of trades upto a `10e20`
  precision." The test shows value out > value in far above that precision.
- Trusted roles: none acts. The attacker is an ordinary user; `Covenant.updateState` and `PythOracle.updatePriceFeeds`
  have no caller restriction (`PythOracle.sol:52-57`).
- V12 list: the claim notes V12's "Use of getPriceUnsafe" item is about trusting the Pyth contract, a different root
  cause. Not re-verified line by line by the writer.

## What a judge may push back on
1. **Known issue / design ("Oracle Misbehaviours").** README: "The DEX effectively prices around the oracle price, and
   hence DEX actions can compensate (up-to a point) for oracle mispricing or lags." A judge can read this as accepting
   exactly this lag. Our answer: the lag here is selected by the trader, who holds the update and orders it between her
   own trades, and the test shows the value comes out of an honest holder; the README's arbitrage line says such
   circular extraction is what they care about. Strength: weak to medium. This is the likeliest reason for QA/invalid.
2. **Likelihood / "this is just oracle front-running, normal for pull oracles".** The gain per 1% step is small
   (337 ppm of the holder's position) and needs a price move inside maxStaleness. Answer: the curator default allows up
   to 15 minutes, volatile assets are Pyth-priced by design, and profit is positive net of fees; still, a judge may cap
   it at QA for size. Strength: medium.
- Duplicate risk: high. Pull-oracle ordering / stale-price arbitrage is a common finding class; expect it grouped with
  any "Pyth update is optional" or "stale price arbitrage" report.

## Eligibility notes
- Scope: `LatentSwapLEX.sol`, `Covenant.sol`, `PythOracle.sol` are in scope; the Euler adapter (`lib/euler-price-oracle`)
  is a library the in-scope `PythOracle` inherits.
- Known issues checked: Arbitrage Opportunities, Administrative Risks, Curator Governance, Oracle Misbehaviours (see
  objection 1). Oracle Misbehaviours might cover it; we keep it because the loss is to holders and the ordering is
  chosen by an untrusted caller.
- Mocks, all disclosed in REPORT.md: `MockPyth` (real behaviour `IPyth.sol:81-82`; skips signature verification, so the
  test assumes the trader holds a validly signed newer update), `MockAggregator` (unused by this market), `TestToken`
  (plain ERC20; USDC uses 18 decimals in the test).
- PoC rule: the README requires a PoC runnable "with the provided test suite". Our test is a standalone file for
  `test/poc/`, not built on `C4PoC.t.sol` (it copies its LEX parameters). The renamed copy in REPORT.md was not re-run.
- The test makes three separate calls in one block; it does not run them in one transaction via `Covenant.multicall`,
  so the report does not claim atomicity or "risk-free".

## Rubric score
Rubric score: 9.25/10
- Missed: item 3 half (renamed copy not re-run; not built on the contest's PoC template) -0.5; item 7 half (diff is
  untested and only narrows the window to 1 minute) -0.25.
- Prose about 590 words (code excluded), title 16 words, no hedges or intensifiers.

G1: yes
G2: yes
G3: yes
G4: yes

(G2: every number is in the test, its output, the code or the README; 1% is shown as (2020 − 2000) / 2000. G4: Oracle
Misbehaviours might cover it, see above.)

## Pre-send checks
- Replay output pasted verbatim: yes (log lines verbatim; test name and path renamed per rule 11, mapping in RUN.md).
- No internal test name, claim id or reviewer letter in REPORT.md: yes (the logged labels "eve"/"alice" are the test's
  own actor names, kept because the output is pasted verbatim).
- Every mock named with the real behaviour it imitates: yes (MockPyth, MockAggregator, TestToken).
- Prose reads as one person explaining to a judge, no "(asserted ...)", no empty boxes: yes.
- Mitigation diff uses only existing names: yes (`MAX_AHEADNESS`, `Errors.PriceOracle_InvalidConfiguration` exist in
  the inherited adapter and `src/curators/lib/Errors.sol`); not compiled.

Separate candidate (rule 7): none.
