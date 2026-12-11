# Candidate S2 against S1 and the v5.2 baseline on a third held-apart set (fixed 12 Dec 2026, before the set exists)

TSK, 12 Dec 2026: build the next candidate and a third held-apart set; correct the three failure modes (off-chain
keepers, tokens above 18 decimals, the too-strict "intended" reading); keep the reduction in wrongly discarded paid
findings; control false payables. Do not register, consume the slot, merge, deploy or promote.

## What S2 is
`candidate/s2-section.md`: S1 (`candidate/s1-section-reference.md`, a byte copy of the pushed S1 section) with these
changes, and only these:
1. Off-chain: actors are assumed to work as described; this removes only harm that REQUIRES them to fail; a keeper's
   existence is not a reason a loss is intended. Plus a Restricted-roles bullet (RESTRICTED = trusted only within its
   limits).
2. Tokens: behaviours (fee, rebasing, hooks ...) stay non-standard by default; properties (decimals, supply) are read
   from the README's token answer: open class covers them, admin whitelist does not, unclear gives CANNOT TELL.
3. Intended: three sources (README, quoted comments/docs, the finding itself); covers the harm, not the mechanism;
   intent resting on unseen code gives CANNOT TELL; absence of an intent statement does not make a finding VALID.
4. Evidence both ways (S5b) and face value first (S5c): VALID needs the harm shown; an unshown loss is CANNOT TELL, not
   VALID; a claim that would not qualify even if true is INVALID, not CANNOT TELL. README-statement bullet limited to
   in-scope code and below scope, known-issue and token rules.
Sources: the dev-set analysis and the S1 held-apart results with Sentinel's review (so payment-validity-real-2026-12-12
and payment-validity-real2-2026-12-12 are both tuned_on for S2; neither can test it).
The v5.2 known-issue section is byte-identical in every packet.

## Data
- Test: payment-validity-real3-2026-12-12, built by a separate agent from Sherlock contests in neither earlier set,
  groups P (paid), N (unpaid on technical grounds), K (known-issue rulings), with key-only tags offchain, token,
  intended, readme_statement (at least 4 cases each). Frozen by hash, key outside the repo until all verdicts are
  committed. Not read by the orchestrator before scoring beyond hashes, counts and a leak grep.
- Regression: the hard set (payment-validity-hard-2026-12-12), seen; never used to tune.

## Arms (identical conditions)
- real3: v5.2 baseline, S1, S2 x {Opus, Fable} x 3 runs = 18 judges. hard set: S2 x {Opus, Fable} x 3 = 6 judges.
- Every judge is an isolated agent (isolation/BREACH.md): its own folder holding only the set's cases/ and its one
  packet; tools Read, Glob, Grep, Write; the guard hook. Same wrapper prompt for all, model passed explicitly, all
  launched together. A run whose guard log shows a denied write, or whose folder changed beyond verdict.json, is
  reported as a breach (kept, scored and flagged).

## Measures (per model, mean of 3 runs)
- paid discarded: P plus paid K answers with payment not_payable (uncertain = retained).
- unpaid wrongly payable: N plus unpaid K answers with payment payable (the S1 test counted N only; Sentinel showed
  that missed Q27).
- uncertainty: answers with payment uncertain, all cases and per group.
- known-issue accuracy: K-group known-axis passes (key's known_expected; doubt passes only where the key allows).
- human-review workload: items a person must look at = payable + uncertain answers (everything retained), and of
  those, retained unpaid items (wasted review).
- target modes: errors (paid -> not_payable, unpaid -> payable) on cases tagged offchain, token, intended.
- overall pass (as before), reported, not deciding.

## Pass rule for S2, per model (all must hold)
1. Keeps the win: S2 paid-discarded <= 2/3 of that model's baseline mean, and <= its S1 mean + 1.
2. Controls false payables: S2 unpaid-wrongly-payable <= min(S1 mean, baseline mean + 2).
3. Workload: S2 retained-unpaid <= S1 mean.
4. Target modes: S2 errors on the offchain + token + intended cases (union) <= S1 errors there, and strictly fewer
   than S1 on at least one of the three tags (if S1 makes no error on any of them, the first condition alone).
5. No hard failure ("known" on a paid case) on real3. On the hard set, S2 hard-failure runs <= that model's v5.2
   record (Opus failed H02 in 2 of 4 v5.2 runs: at most 1 of 3 S2 runs; Fable 0 of 4: none).
6. Known-issue: K known-axis pass mean >= baseline mean; hard-set B-category pass mean within 1 of the v5.2 mean.
Otherwise S2 FAILS for that model, recorded in full beside S1's result. S1 and its result stay as pushed.

## Model comparison
Within S2: "Fable better" only if its mean overall pass exceeds Opus's by at least 1 and it is higher in at least 2 of
3 paired runs; likewise for Opus; otherwise no reliable difference. Also reported: each model's S2 measures side by side.

## Sentinel
A fresh Fable recomputes every number, checks the scorer against this plan and reads the reasons on every disputed
case (any case where arms or runs disagree, every target-tag error, every hard failure).

## Limits, stated now
Sherlock only; 2023-24 contests the models may know; README and finding only; 3 runs per arm; tags chosen by the
builder from the rulings.
