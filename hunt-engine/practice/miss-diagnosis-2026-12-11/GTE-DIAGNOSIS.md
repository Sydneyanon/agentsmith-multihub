# GTE spot CLOB (Code4rena 2025-07, scope commit 92a8839): why three judged bugs were missed

Practice run 2026-12-10, graded 2026-12-11. Historical analysis only.
Paths: `S/` = `hunt-engine/practice/sealed/12-2025-07-gte-clob/` in the worktree; `repo/` = the contest clone at 92a8839
(in this folder). Dollar values are from `hunt-engine/practice/grades/12-2025-07-gte-clob-files/misses.json`.

Total recorded loss: H-01 $74 + H-03 $8,711 + M-04 $4,214 = $12,999 (the run's CERTAIN+PROBABLE estimate was $1,983).

What I could not check: I did not run any test (forge is not on PATH in this session), so statements of the form
"this test left the book corrupted" are read from the code, not replayed. I did not re-read the Zellic PDFs; the Zellic
3.9 wording is taken from the gate judges' quotes. The grade says the Opus chain reviewer stopped "while reading
Book.sol"; the sealed `S/review/C/STATUS.json` does not name a file, so I could not confirm that detail.

---

## H-01 (High, $74, 26 finders): `prevOrderId` never reaches storage

### 1. What was inspected and reported
- Owner: reviewer A. `S/prompts-as-sent/first-pass-A.md:20` assigns "S08: contracts/clob/types/Book.sol lines 1-527"
  with "examine every function in them, internal and private ones too".
- A's `S/review/A/areas.json`: "S08 done: Book.sol read line by line; all BookLib/CLOBStorageLib functions checked incl.
  boundary ticks, empty trees, rounding". A's notes (`S/review/A/notes.md`) have no bullet on the order list; the only
  Book lines are "sound: Book OI accounting" and "sound: order ids".
- A even names the removal function in its own claim: `S/review/A/claims.json` A-01 lists
  `BookLib.removeOrderFromBook` and `BookLib._updateLimitRemoveOrder` and cites "Book.sol:307-318".
- Coverage ledger: there is NO stone for any Book.sol function. `tools/coverage_ledger.py` line 8: "A STONE is one
  externally callable function"; every function in Book.sol is `internal` or `private`. All 26 of A's marks are on
  CLOB.sol / Operator / CLOBManager / AccountManager. The run record's "stones 81, turned 81, unturned 0" says nothing
  about `addOrderToBook`. The grade's wording "Reviewer A ... marked its stones sound" is loose: there were none to mark.
- Arm X (extreme-input fuzz) tested exactly these functions: `S/arms/X/extreme.json` entry
  "BookLib.incrementOrderId / addOrderToBook / removeOrderFromBook / _update* (private) ... 6 orders, mixed sides,
  8 prices, random removal mask (10k) ... result: no-fault ... observed: OI, numBids/numAsks, trees and limits exact".
  The test (`S/arms/X/test/XExtreme.t.sol:354-392`) asserts only open interest, order counts and tree size.
- Reviewers A, B, K and X each built the M-03 test with two orders on the worst level and evicted the tail, then asserted
  only `numOrders`: `S/review/A/test/ReviewA.t.sol:93-94` ("worst level still alive"),
  `S/review/B/test/ReviewB_CLOB.t.sol:154`, `S/arms/X/test/XClaims.t.sol:104`, `S/arms/K/test/KArm.t.sol:157`.
- Chain reviewer C (Opus): stopped by a safety check, nothing written (`S/review/C/STATUS.json`). Chain reviewer D
  (Fable): no mention of the list in `S/review/D/notes.md`.
- Arm P (stated behaviour): found it. `S/arms/P/HANDBACK.md`: "P-06 (High) order-book linked list: stored orders keep
  prevOrderId 0, so removing a non-first order cuts off earlier orders at that price". Its test file is sealed
  (`S/tests/arms/P/P_LinkedList.t.sol`, three tests, reported passing). The arm was stopped by a safety check before
  writing claims; `S/arms/P/STATUS.json`: "nothing from them is fed to any other arm".
- No claim, seen item, drop or verdict anywhere in the main arm, K or X mentions `prevOrderId` (grep over `S/`).

### 2. The clue
`repo/contracts/clob/types/Book.sol`:
- line 150-154 `addOrderToBook(Book storage self, Order memory order)` calls `_updateBookPostOrder` then
  `_updateLimitPostOrder`.
- line 269 (inside `_updateBookPostOrder`): `self.orders[order.id] = order;` : the memory struct is copied to storage.
- line 281 (inside `_updateLimitPostOrder`, which runs AFTER): `order.prevOrderId = tailOrder.id;` : written to the
  memory copy only. Line 280, one line above, writes `tailOrder.nextOrderId` through a `storage` pointer. The two
  halves of one link are written to two different places.
- line 320-327 (`_updateLimitRemoveOrder`) reads the field: `OrderId prev = order.prevOrderId; ... if (!prev.isNull())
  ... else limit.headOrder = next;` and `else limit.tailOrder = prev;`.
So a field that removal logic depends on has no write that reaches storage.

### 3. Missed, misunderstood or never examined?
Missed (never noticed) by every reviewer that finished: A, B, D, K, X. Not "never examined": A read the file and cites
lines 307-318, two lines above the read at 320. Not "misunderstood": nobody wrote a reason for it being fine.
It was also executed without being observed: by my reading of the code, evicting the tail of a two-order level (the
setup in the four M-03 tests above) leaves that level with `numOrders == 1`, `headOrder == 0`, `tailOrder == 0`, because
the tail's stored `prevOrderId` is 0. Those tests assert `numOrders == 1` and stop. X's 10,000-run add/remove fuzz hit
the same path with an oracle that cannot see it. (Read from the code, not replayed.)
One reviewer (arm P) did notice it and proved it; that result was lost to process, not to reading.

### 4. Responsible steps
1. First-pass reviewer A (owned Book.sol; value-flow lens and a "math: try extreme inputs" brief for this file; a
   linked-list write is neither).
2. Test oracles in arms A/B/K/X: aggregate counters only, no structural check of the list.
3. Coverage accounting: internal library code has no stones, so the ledger reported full coverage of a file whose
   functions it does not list.
4. Safety-stop handling: arm P's finding with a passing test on disk was sealed "for the record only". The Opus chain
   reviewer was also stopped. Standing policy (AUTOPILOT.md: "A reviewer stopped by a safety check is still not
   relaunched or reworded") was followed as written.
Not responsible: drop rule, harm step, prove step, gate judges (nothing reached them).

### 5. Smallest general improvement
Clue class: a lost write. A storage field that some code path reads to make a decision but that no path writes to
storage, typically because a `memory` copy is changed after it was stored, or one half of a paired update goes through
a `storage` pointer and the other through a `memory` variable.
Proposal: a per-field read/write table built before the first pass (static, cheap): for every field of every struct kept
in storage, list the lines that write it to storage and the lines that read it. Any field with a reader and no storage
writer other than a whole-struct copy becomes a seen item that must be tested. Slither's 27 in-scope findings on this run
did not include it, so this is a new check, not a setting.
A second, complementary form: for every hand-rolled container (list, tree, queue), the first test a reviewer writes must
walk it and compare with its counters (walk head to tail equals `numOrders`; next-of-prev is self).
Measure on unseen code: (a) mutation score: delete or redirect one storage write per run in code the engine has not
seen and count how many the engine reports; (b) on past contests, recall on judged findings tagged "state not
persisted / memory vs storage".
False alarms: fields filled only by whole-struct assignment on purpose, fields written in assembly, reserved fields,
view-only readers. Expected to be few per contest and each costs one small test.
Separate, cheaper item for TSK to decide (a policy choice, not a rule I can recommend past his standing policy): when a
stopped reviewer has left test files on disk, have the prove step replay them as seen items. That uses work already
done and does not relaunch or reword the stopped step. On this night it alone would have put H-01 in arm P's lists.

### Is "looked at, not suspected" accurate?
Yes for the main engine: A read it and suspected nothing. Incomplete for the night: one arm suspected, proved and
reported it, and the engine discarded that. The $74 value (26 finders) makes this the cheapest miss but the clearest
reading failure.

---

## H-03 (High, $8,711, 2 finders): `amend()` does not count toward `maxLimitsPerTx`

### 1. What was inspected and reported
Four reviewers saw it and all set it aside for the same reason:
- Reviewer B, `S/review/B/notes.md` last line: "sound: known issue 'amend does not increment the max limits per tx
  counter' was confirmed in code and left alone as publicly disclosed and out of scope." It has no entry in B's
  `seen-low.json` or `dropped.json`, so the main arm's `S/hunt/drop-ledger.json` has no row for it and the gate judges of
  the main arm never saw it. `S/hunt/breach-check.txt` reports one breach (a D note) and not this line; AUTOPILOT.md
  section 4c says why: "`breach_check.py` reads only `seen*.json` and skips 'sound:' notes, which is how GTE H-03 was lost".
- Arm K, `S/arms/K/dropped.json` K-D02: "Amend bypasses the per-tx limit counter ... known-issue: README 'Transient
  Transaction Limit Error in Amendments' ... same root cause ... observed: not re-tested". `S/hunt-arm-K/drop-ledger.json`
  marks it `allowed_drop: known-issue (quoted known-issues source)`, `carried: false`.
- Arm X, `S/arms/X/dropped.json` X-D04: "Bypass via amend is the README known issue."
- Reviewer D notes list the README entry among known-issue sources read.
- A's coverage mark for `CLOB.amend` is a claim on a different bug (A-04, cancelTimestamp ignored).
No test of the bypass was written by anyone.

### 2. The clue
Code: `repo/contracts/clob/CLOB.sol:369` `ds.incrementLimitsPlaced(address(factory), msg.sender);` in `postLimitOrder`;
`amend` (lines 390-408) and `_processAmend` / `_executeAmendNewOrder` (644-703) never call it, although line 689-697
removes the order and places a new one at a new price through `_executeBidLimitOrder` / `_executeAskLimitOrder`.
The reviewers had this.
The clue that was not acted on is in the README, lines 33-37: "As this vulnerability was publicly disclosed, it should
be considered out-of-scope. Any submissions that were created prior to the dissemination of the code walkthrough will
be considered in-scope." The entry is conditional on submission time: it is a statement about who gets paid, not a
statement that the behaviour is intended or accepted. And the history shows it: `git show 92a8839` is "update to known
issues", dated 1 Aug 2025, and its whole diff is these six README lines. The practice scope commit is the commit that
added the entry, mid-contest.

### 3. Missed, misunderstood or never examined?
Neither missed nor unexamined: found in code by B, K and X. Reasoned away. Quotes: B "left alone as publicly disclosed
and out of scope"; K "known-issue: README ... same root cause"; X "is the README known issue". All three quoted or
relied on the first sentence of the entry and not the second.

### 4. Responsible steps
1. The drop rule itself (DROP-RULE v4 rule 1), applied correctly: the README's known-issues section names the same root
   cause, the line was quoted. The rule has no notion of a conditional entry. K's drop is rule-compliant.
2. Rule 2 of the same version ("Eligibility is never a drop") was the applicable principle and was not applied, because
   the entry sits under the heading "Publicly Known Issues".
3. First-pass reviewer B plus `breach_check.py`: the dismissal lived in a `sound:` notes line, which the check skipped,
   so on the main arm the item never became a seen item, a test or a gate ruling.
4. Practice set-up: the run hunted the post-disclosure README.
Not responsible: reading, harm, prove, gate judges (never asked on the main arm).

### 5. Smallest general improvement
Clue class: a known-issue entry that is about payment or timing (disclosed during the contest, before/after a cutoff,
first reporter) and not about the behaviour being accepted.
The worktree already carries a fix for this written after the grade: AUTOPILOT.md section 4c (`tools/known_issue_check.py`,
"sound:" notes included) and 4d (`tools/payment_validity_check.py`: reopens any known-issue call "whose FULL README
entry ... states a time or payment condition" and sends it back to the judges for validity only; the file says it
reopens exactly K-D02, B's notes line and X-D04 on the five sealed runs "and nothing else"). That was fitted with this
answer known, so it proves nothing yet; AUTOPILOT.md itself says it "catches wording it knows, not every phrasing".
A wording-independent addition: diff the known-issues section between the contest's first commit and the scope commit.
Any entry added after the start was by construction unknown when the contest opened; treat it as an eligibility note,
never a drop, and test it. This uses git history, not phrasing.
Measure on unseen contests: number of known-issue entries added after the start commit, how many items the engine
dropped against them, and how many of those the judges paid.
False alarms: on a live contest entered after the disclosure such a finding really is unpaid, so the item must be
shown to TSK as "valid, payment depends on timing" and not as a submittable High; on platforms that punish a low valid
ratio it should stay out of the submit list by default.

### Is "looked at, not suspected" accurate?
No. This was suspected and confirmed in code by three reviewers and dropped by rule; `suspected_dropped` is right.
Two cautions on the $8,711: (a) it is two-thirds of the night's recorded loss and it comes from a rule doing what it
says, not from a failure to read code; (b) it is only winnable by a hunter who submits before the walkthrough. The
engine found it unaided, so a run at the contest's opening commit would very probably have claimed it, but a run on
92a8839 in real life would have been too late to be paid. The grade should carry that distinction.

---

## M-04 (Medium, $4,214, 1 finder): free eviction of honest orders by orders that expire or are cancelled at once

### 1. What was inspected and reported
- Reviewer B, `S/review/B/seen-low.json` B-S14: "Eviction of non-competitive orders compares price only; anyone can
  evict far orders with a min-size order ... Same root cause as Zellic CLOB+Launchpad 3.9 (acknowledged, design). Known."
  No test at first; the carry-forward step forced one ("seen item with no recorded test attempt",
  `S/hunt/drop-ledger.json` row B-S14).
- Prove step: `S/hunt/prove-3-results.json`, test `test_P3_BS14_minOrderEvictsLargeFarOrderWhenBookFull`: one 0.005
  order evicts one honest 10-ether ask on a full side. One eviction, attacker's order left resting.
- Harm step: `S/hunt/harm-4.json` B-S14: "availability_only ... the maker is refunded the full 10 ether (asserted),
  loses only the resting order; no funds lost".
- Gate: all four judges INVALID, ground known-issue (`S/verdicts/current-opus.json`, `current-fable.json`,
  `candidate-opus.json`, `candidate-fable.json`), quoting Zellic 3.9: "this will allow a malicious user to cancel all
  orders in the furthest tick boundaries from the current price, replacing them with slightly better prices but much
  smaller volumes", and `no_test_can_change`. It ended in LEADS. No strengthening ask was issued for it.
- Related items that came close: D-S01 and K-S07 (an expired order blocks post-only orders); D-01's third test
  (`S/review/D/notes.md`: "test_D01c (1000 dust levels replace the whole ask side; honest 30 ether of asks
  refunded/evicted; total attacker cost 0.0025 ether base + 0.0013 ether quote fees)"), which shows the M-04 outcome
  (the whole honest side wiped for almost nothing) by a different route and was matched to H-02.
- Arm X tested expiry only as a unit: `S/arms/X/extreme.json` "OrderLib.isExpired ... ts 0, ts == now, ts == now-1 ...
  no-fault".
- Nobody recorded, as a claim, seen item, drop or note, that an order may be given an expiry one second ahead or be
  cancelled in the next transaction, or what that does to the cost of the eviction attack (grep over `S/review`,
  `S/arms`, `S/hunt` for expiry/cancel wording finds only the items above).

### 2. The clue
- `repo/contracts/clob/CLOB.sol:381`: the only time check on a new order is `if (newOrder.isExpired()) revert
  OrderExpired();`, and `Order.sol:89` makes that `cancelTimestamp < block.timestamp`. There is no minimum lifetime.
- `CLOB.sol:410-425` `cancel`: full refund, no minimum resting time, no fee.
- `CLOB.sol:592-597` and `625-630`: on a full side, a better-priced order evicts the worst order.
- README line 110: flooding protection rests on "a minOrderSize and maxLimitsPlacedPerTx"; both assume that occupying
  book space costs locked capital.
Put together: the capital the protection relies on can be taken back at once, so the eviction costs gas only, and on a
book with nothing on the other side there is no fill risk. That combination is what the judge paid; the price-only
comparison alone is the old Zellic finding.

### 3. Missed, misunderstood or never examined?
Two different things happened.
- The eviction rule: noticed, proven, and judged a known issue. On the wording the judges quote, that ruling is
  defensible; Zellic 3.9 describes evicting "all orders in the furthest tick boundaries".
- The part that made M-04 payable (no minimum lifetime, free cancel, so zero cost and zero risk): never noticed. The
  lines were read (A's areas say "Order.sol read; ... expiry (strict <, 0 = never)"; B "read every line of CLOB.sol
  incl. ... cancel, expiry, eviction"), but nobody connected them to the cost of an attack.
Also: both first-pass reviewers ran lens A, value flows (`S/review/A/notes.md` and `S/review/B/notes.md` headers;
`first-pass-A.md:14`, `first-pass-B.md:14`). Lens C of `prompts/01b-review.md` ("state over time: ... periods, queues,
liveness") was given to no one on this run.

### 4. Responsible steps
1. First pass (A and B) and chain reviewer D: did not ask what the attacker gets back. Lens C unassigned.
2. Prove step: tested the single smallest case of B-S14 and did not scale it or unwind the attacker's position,
   although DROP-RULE v1 says of small effects "first scale it (repeat it ...)".
3. Harm step: recorded the victim's refund and never the attacker's cost, so "costs nothing" was not on the page.
4. Gate judges' known-issue test: compared root-cause wording only. A minor contributor: with the evidence they were
   given, their ruling was reasonable.
Not responsible: drop rule (the item was carried, not dropped), coverage accounting.

### 5. Smallest general improvement
Clue class: a protection that works only while a resource stays committed (locked capital, a resting order, a stake, a
queue slot), next to a path that lets the committer take it back immediately (cancel, a user-chosen expiry or
deadline, instant withdraw).
Proposal: in the harm step, for every availability or griefing claim, assert two more numbers in the test: the
attacker's net cost after unwinding by every public exit (cancel, let it expire with `vm.warp` by one second,
withdraw), and the effect repeated up to the per-transaction and per-side limits. A claim whose attacker cost is zero
after unwinding carries that fact to the judges, including when the mechanism is in a prior audit, as
`known-issue variant: cost differs`, for TSK's decision.
Measure on unseen code: share of availability claims that carry an asserted attacker net cost; and on graded past
contests, recall on judged findings of the "free option / costless griefing" type before and after.
False alarms: many protocols allow free cancel by design and judges often rate such griefing QA; this will add
judge's-call items and lower precision. M-04 itself had one finder and needs a one-sided book, so similar items will
often be unpaid. Assigning lens C to one first-pass reviewer is the alternative with no new rule; its cost is one of two
value-flow reads.

### Is the recorded label accurate?
Only half. `proven_judged_out` describes B-S14, which is a different and genuinely known claim. For the mechanism the
judge paid, the true first loss step is `examined_not_suspected`: so the owner's "looked at, not suspected" fits M-04
better than its recorded label does. The grade's "partial match in LEADS" (which puts $4,214 into the `all_lists`
figure of $6,372) is generous: B-S14 as written would most likely have been rejected as the Zellic finding.

---

## Summary

| Miss | Value | Loss step as recorded | Loss step as I find it | Responsible step | Clue class | Proposed improvement |
|---|---|---|---|---|---|---|
| H-01 prevOrderId not persisted | $74 | examined_not_suspected | Same for the main engine (read, and executed in four reviewers' tests and a 10k-run fuzz, never observed). Also found and proven by arm P, then discarded after a safety stop | First-pass A; test oracles (counters only); coverage ledger has no stones for internal library code; safety-stop handling | Lost write: field read by logic, never written to storage (memory copy changed after the store) | Per-field read/write table before the first pass; container walk-vs-counter check in tests; measure by mutation score on removed storage writes. Policy option for TSK: replay a stopped reviewer's on-disk tests |
| H-03 amend not counted | $8,711 | suspected_dropped | Same. Found in code by B, K, X; dropped by DROP-RULE v4 rule 1 as written; on the main arm it sat in a "sound:" note the breach check skipped. Scope commit 92a8839 is the commit that added the entry | Drop rule (conditional known-issue entry); B's notes plus breach check; practice set-up | Known-issue entry that states a payment/time condition, or was added after the contest began | Already added after the grade (AUTOPILOT 4c, 4d; fitted to this case, unproven). Add: diff known-issues between start commit and scope commit; late entries are eligibility notes, never drops |
| M-04 free eviction by instant expiry/cancel | $4,214 | proven_judged_out (B-S14) | examined_not_suspected for the paid mechanism; B-S14 is the known Zellic 3.9 item and was fairly ruled known | First pass and chain (no time/liveness lens assigned); prove step (smallest case only); harm step (victim refund recorded, attacker cost never) ; gate known-issue test (minor) | Protection that assumes a resource stays committed, beside an instant exit | Harm step asserts attacker net cost after unwinding and the effect at the limits; zero-cost variants of known mechanisms go to TSK flagged, not silently known. Or assign lens C to one first-pass reviewer |

"Looked at, not suspected" as a label for the night: true for H-01 ($74), false for H-03 ($8,711, suspected and dropped
by rule), and true for the part of M-04 that mattered ($4,214) although it was recorded otherwise. By value, 67% of the
recorded loss was a rule decision, not a reading failure.
