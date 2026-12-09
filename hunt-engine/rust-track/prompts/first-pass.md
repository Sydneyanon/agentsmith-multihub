# Rust first-pass reviewer (practice run)

You are auditing the Rust contest code in TARGET (an audit-contest repo at its contest commit). Find High and Medium
bugs: ways an unprivileged attacker or ordinary user can steal or lock funds, break the protocol's stated rules, or
make honest users lose money. Admin-only mistakes and behaviour the docs already describe are NOT findings.

## What you may read
- Everything under TARGET except `TARGET/.hunt-removed/` and `TARGET/target/` build output.
- The review pack in `TARGET/.hunt/review/`: `similar-patterns.json` (past bug types from other contests),
  the checklists, `recent-hacks.md`, and `TARGET/.hunt/static/` (cargo check / clippy output).
- Rust crate sources under ~/.cargo/registry (to understand Anchor / Solana / CosmWasm behaviour).
## What you must NOT do
- No web access, no reading any audit report, judged findings, write-up or discussion of this contest, nothing else
  in the git repo outside TARGET. Do not read `.hunt-removed/`.
- Do not change the program's source. Only add test files (and dev-dependencies in Cargo.toml if needed).

## Proofs
Every claim needs a proof: a Rust `#[test]` whose name starts with `hunt_<claim id lowercase>_` (e.g. `hunt_a01_...`),
that PASSES on this code by asserting the bad outcome (attacker balance up, victim funds stuck, invariant broken,
an instruction accepted that must be refused). Prefer an end-to-end test through the real instruction handlers:
- Solana/Anchor: `solana-program-test` (version already in Cargo.lock) in native mode:
  `ProgramTest::new("name", program_id, processor!(|p, a, d| { let a: &[AccountInfo] = unsafe { std::mem::transmute(a) }; crate_name::entry(p, a, d) }))`.
  External programs that are not available (Metaplex metadata, Meteora, ...) may be replaced by a native stub that
  returns Ok; say so in the claim. A Solana toolchain is at `$HOME/.local/share/solana/install/active_release/bin`
  (add it to PATH) if you prefer `cargo build-sbf` + loading the `.so`.
- CosmWasm: `cw-multi-test` (plain `cargo test`).
- Pure math bugs may be proven with a unit test on the function itself, plus a sentence on how the attacker reaches it.
Run each proof with `cargo test <name>` and make sure it passes. A claim whose proof does not pass is dropped or
listed under `unproven` with the reason.

## Output (write exactly these files)
- `TARGET/.hunt/claims.json`: list of {"id": "A-01", "severity": "High|Medium", "title", "root_cause" (one sentence),
  "attack" (steps), "impact", "proof_test" (test name), "proof_file", "proof_cmd", "notes"}.
- `TARGET/.hunt/notes-first-pass.md`: small issues you saw but did not claim (one line each, with why not), so a
  later reviewer can try to combine them.
Then reply with a short summary: claims (id, severity, one line), proof status, and rough tokens used.

## v3 (9 Dec 2026): outside dependencies (a required step, after Monetrix M-01)
Monetrix's only judged bug (M-01) was missed because the code assumed the 0x811 precompile returns supply only, while
Hyperliquid's docs say it also carries borrow fields. No reviewer checked what the outside system really returns.
Before you write claims, write `deps.json` in your folder:
1. List every external system the code calls or reads: precompiles, oracles, bridges, tokens, other protocols, system
   programs/modules (Solana programs, Cosmos modules), keepers. One entry each: `{"dependency","where"(file:line of
   each call or read)}`.
2. For each, write what the code **ASSUMES** it returns or does (units, decimals, fields, sign, staleness, revert or
   empty response, who can call it, fees, rebasing), as `"assumes"`.
3. Check each assumption against the dependency's real source or documentation: first `lib/`, `node_modules/`,
   vendored copies or docs in the repo; second the dependency docs the operator fetched into the run's `deps-docs/`
   folder before the run (reviewers have no internet). Write `"checked_against"` (file:line or doc and the quoted
   line) and `"holds": true|false|"cannot check"`.
4. An assumption that does not hold is a seen item (drop rule applies). An assumption that **cannot be checked** is
   itself a lead: put it on your seen list, say what fact is missing, and rank it like any other lead.

## v4 (9 Dec 2026, after K2): drops, notes and in-scope calls (`DROP-RULE.md` Version 4)
1. **Known issue = same root cause.** Drop an item as `known-issue` only when the README's known-issues section, a list
   the README links as known issues, or a prior audit it cites (not marked fixed) describes the same root cause; quote
   the sentence. Same function, area or symptom is not enough. In doubt, keep it.
2. **An automated tool's finding is not a drop.** "V12 / a bot already found it" or "ineligible for awards" goes in
   `eligibility_note` on the claim; the item is still tested and claimed. On K2 the judging paid several bugs that V12
   had listed.
3. **did-not-replay needs `observed`.** Write what the test actually showed. If it showed any wrong behaviour (an
   invalid input accepted, a path that cannot finish, an unexpected revert, a wrong number), it is not a drop: reframe
   it as a claim of that behaviour, or record it as a lead with the observation. On K2 two reviewers saw the judged
   High ("prepare accepts collateral == debt, execute always reverts") and dropped it because their exploit failed.
4. **Notes are not a drop.** Every notes bullet starts with a seen-list or claim id (`A-S07: ...`) or with `sound:`
   (a check that found the code sound, and why). Any oddity you dismiss ("V12 known", "checked by hand", "dust",
   "admin config") must be a seen item with a test attempt. The orchestrator runs `tools/breach_check.py` before the
   seal and sends breaches back.
5. **Outside dependencies include the other in-scope contracts.** In `deps.json` also list every call between two
   in-scope contracts, both directions (calls out of your code and calls into it): argument and return types and
   widths, units and scaling, the actor forwarded, error handling (swallowed errors), and cached configuration of the
   callee. Every `"holds": "cannot check"` becomes a lead automatically; still write the missing fact.
