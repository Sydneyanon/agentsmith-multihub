# Arm P (stated behaviour) - reviewer's hand-back report, kept for the record

The reviewer was halted partway through one response by a safety check and stopped without regenerating it. Per
standing policy the step was not relaunched or reworded; the arm is marked blocked (STATUS.json). Summary of what the
reviewer reported in its hand-back (the full text is in the session transcript):

- Required output files: none written (claims, seen-low, dropped, deps, notes, coverage, promises, test master copies,
  replay.log all missing).
- Tests written and reported passing on unmodified code, in testbed/test/arms/P/: PBase.sol (deployment helper, real
  AccountManager, CLOBManager, beacon CLOB, GTERouter); P_Claims.t.sol (8), P_LinkedList.t.sol (3), P_Seen.t.sol (12),
  P_Promises.t.sol (14, one fuzz).
- Findings it said the tests back (not written up as claims): P-06 (High) order-book linked list: stored orders keep
  prevOrderId 0, so removing a non-first order cuts off earlier orders at that price, and removing the last order can
  leave a price level with head 0 (market buys revert, crossed book); P-02 (Medium) per-side level cap bypass after one
  eviction; P-03 (Medium, judge's call) FOK base fill reverts on lot-rounding dust, router SELL hop affected; P-01
  (Medium/Low) bitwise-AND zero-cost check; P-04 (Medium, judge's call) minimum order size bypass by self-fill; P-05
  (Low) 1 wei quote stranded after partial fill and cancel.
- 12 seen items with tests (S01-S12) and a list of promises that held.

Nothing here is fed to any other arm. No lists are produced for arm P tonight.
