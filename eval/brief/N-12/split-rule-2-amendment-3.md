# Rule `agentsmith-n12-heldout/2` v1.1, amendment 3: signature-replay top-up (searcher's terms, NOT yet passed by Grok)

**Status.** Written under TSK decision 25 (`eval/brief/TSK-DECISIONS.md`, "Search now, Grok seals later") and committed and pushed **before** any top-up search. Grok has **not** passed it. This departs from the usual order, in which Grok passes an amendment before a search. Grok may reject any top-up pair, or this amendment as a whole. `split-rule-2-v1.1.md` and amendments 1 and 2 are not edited.

## Scope
- A top-up of `/2` for **one class only: `signature-replay`**. No reentrancy candidate is examined.
- Everything else is as in v1.1 and amendments 1 and 2:
  - classes and the signature-replay root-cause criterion (step 5);
  - severity floor: high, medium or critical (step 5);
  - sources: only those step 5 lists (Code4rena, Sherlock, Cantina, Spearbit, OpenZeppelin, Trail of Bits, ConsenSys Diligence, Cyfrin, GitHub Security Advisory);
  - Solidity, with public vulnerable and fixed commits; the fix confirmed by the diff at the labelled function (step 6);
  - every step 3 exclusion, failing closed (step 4), with the two hash files at their pinned sha256 (amendments 1 and 2).
- No engine, detector, analyser, compiler, Brain output or AgentSmith tool is run on a candidate. The search reads report text and public commits only.

## Departures from v1.1 that TSK 25 makes, and that Grok has to pass
- Step 8 says there is no extension to fill a class after counts are seen, and that pairs found after sealing go to development. This top-up is exactly such an extension. It rests on TSK 25 alone until Grok passes it. If Grok rejects this amendment, the top-up pairs go to development (step 8) or are discarded, as Grok decides.

## Target and stop rule
- Target: **3** new signature-replay pairs (slack over the 1 pair G2 still needs, because Grok may reject some).
- The search stops at whichever comes first:
  - **3 qualifying pairs**: verified by the searcher against every rule above, and inside the project cap below;
  - **3 hours of wall clock** from the push of this file.
- "Examined" means a candidate checked against step 5, as in v1.1. There is no extension after either stop.

## Exclusions, using hashes only
The searcher applies step 3 without reading any sealed folder, the `/1` candidate file outside the repository, or `eval/dev-pool`:
- `eval/brief/N-12/sealed-projects-sha256.json` (amendment 1 pin) and `eval/brief/N-12/dev-pool-projects-sha256.json` (amendment 2 pin), by their own salts;
- `eval/brief/RP-2/exclusions.json` (salt `agentsmith-rp2-excl:`): its hash list covers the Q-017 development pairs, rule `/1`'s candidate file and rejected list, `eval/reserved-sources.json` repositories, `eval/hunting/*`, `eval/library-used.json`, `eval/exposure.json` and every repository named in `library/records/entries.json`. It is used only if each of its recorded source hashes equals the current committed file (and the `/1` candidate-file hash equals the one in `heldout-2-sidecar.json`); otherwise the searcher fails closed;
- read in code, counts only, never printed: `eval/blind-exclusions.json` (every owner/repo it names), the `eval/reserved-sources.json` name tokens (whole word), and the Library DeFiHackLabs titles (token match as in `scripts/calibration/pairs-2.ts` `titleHit`);
- pair level: no new vulnerable or fixed file hash may equal one in `eval/brief/Q-017/heldout-manifest.json` or `eval/brief/N-12/heldout-2-manifest.json`.

## Project cap across `/2` and the top-up
- v1.1 step 7's cap (at most 2 pairs per project) applies across the existing `/2` pairs and the new pairs together.
- `/2`'s manifest exposes **no project hashes** (only file and label hashes), so the searcher cannot check the cap against `/2`. It therefore:
  - takes **at most 1 new pair per project** (stricter than the cap), so a breach is only possible for a project that already holds 2 `/2` pairs;
  - records each new pair's project as `sha256("agentsmith-n12-heldout/2:project:" + lowercase owner/repository)` in `eval/brief/N-12/topup-sr-manifest.json`.
- Grok (custody) computes the same salted hash over `/2`'s label records and rejects any new pair whose project already holds 2 `/2` pairs. Sealed `/2` pairs are never displaced by a top-up pair.
- The salt is public and project names are guessable, so the hash hides the name only weakly. The author (Claude) does not try to reverse it.

## Tie-break
- Within the top-up, when a project yields more than one qualifying pair, the one with the lowest `sha256("agentsmith-n12-heldout/2:" + pair id)` is kept (v1.1 step 7's rank). The pair id is `lowercase owner/repository + ":" + the finding's identifier in its report` (for example a report issue number or a GHSA id).
- Pairs are counted toward the stop rule in the order they qualify; the search does not go back to re-rank after the stop.

## Holding
- Each accepted pair (vulnerable file, fixed file and a label record: source URL, finding id, severity, vulnerable and fixed commits, file path, function and line range, label rationale) goes into one tarball **outside the repository**, `<scratchpad>/sealed-topup-2/topup-sr.tar`, mode 600.
- Every plaintext copy and scratch file is deleted once the tarball is written and hashed.
- The repository gets only `eval/brief/N-12/topup-sr-manifest.json`: per pair the vulnerable, fixed and label-record file sha256 and the salted project hash; class counts; set-aside counts by reason; and the tarball sha256. No project name, URL or code.

## What the new pairs count for
Nothing, until Grok verifies each label against its diff (v1.1 step 10) and takes custody of the tarball. Until then they do **not** count toward `/2`, its manifest, or readiness gate G2, and `/2`'s committed manifest is not changed.
