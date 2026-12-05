# N-12 held-out rule `/2`, version 1.1: sealed reentrancy and signature pairs

This version supersedes the draft `split-rule-2.md` (commit fd0a91c). The draft is kept unchanged. Version 1.1 adds Grok's required edits A to F (thread 0bd36050 #27). It is committed and pushed before any candidate search. Grok's PASS of this version and its sequence number, and the creation time of the first candidate file, go into the manifest notes (Grok #27).

TSK decision 15: "add sealed reentrancy and signature pairs from projects outside the dev pool".

Rule `/1` (`split-rule.md`) and its sealed set are unchanged. This rule adds a second sealed slice and moves no existing pair.

## Rule `agentsmith-n12-heldout/2` (v1.1)

1. **Classes.** Only `reentrancy` and `signature-replay`. The pair label `signature` is read as `signature-replay` through `PAIR_CLASS_ALIASES`.

2. **Unit.** The project: the lowercase `owner/repository` that holds the pair's code.

3. **Ineligible projects (A).** A project is excluded if any of these names it:
   - `eval/library-used.json`, `eval/exposure.json`;
   - **every project with a Knowledge Library entry** (`library/records/entries.json`, all 1072 entries including the 919 DeFiHackLabs entries). The engines have seen the Library, so a Library project is not unseen;
   - `eval/brief/Q-017/dev-pairs.json` (the development pairs);
   - rule `/1`'s candidates: the Q-017 candidate file (`<q017>/candidates.json`, outside the repository, as in `eval/brief/Q-017/build.log`) and `eval/brief/Q-017/candidates-rejected.json`. This includes rule `/1`'s 7 held-out projects;
   - `eval/dev-pool/pool.json` and `eval/dev-pool/used.json`;
   - `eval/reserved-sources.json`: every `repository` and `name-token` reservation (for example `scroll-tech/usx-contracts` and the token `usx`, and `alchemix`). A token matches a project name as a whole word;
   - `eval/blind-exclusions.json` (for example `agave-dao/protocol-v2`);
   - `eval/hunting/*`: every repository named in it;
   - **the projects behind the sealed sets** `eval/heldout3`, `eval/heldout4` and the USX benchmark (`eval/usx-vs`). Those folders are sealed, and neither I nor the builder opens them. Grok (custody) supplies their project names as one committed file of hashes, `eval/brief/N-12/sealed-projects-sha256.json`: `sha256("agentsmith-n12-sealed:" + lowercase owner/repository)` per project. The builder compares hashes.

4. **Fail closed (B).** The builder stops with an error if it cannot read any source in step 3. That includes the Q-017 candidate file outside the repository and `sealed-projects-sha256.json`. It never treats a missing or unreadable file as "no exclusions". The builder prints how many projects each source excluded, as counts only.

5. **Selection criteria, written before the search (C).** A candidate is a finding that meets all of these:
   - it comes from a public audit report or advisory: Code4rena, Sherlock, Cantina, Spearbit, OpenZeppelin, Trail of Bits, ConsenSys Diligence, Cyfrin, or a GitHub Security Advisory;
   - it is rated high or medium (or critical);
   - its root cause is in the class:
     - **reentrancy:** state written after an external call (single-function, cross-function or cross-contract), or a view read during a callback (read-only reentrancy);
     - **signature-replay:** a signature accepted more than once or out of scope, through a missing nonce, chain id, deadline, domain separator or contract binding, or an `ecrecover` zero-address or malleability check;
   - the code is Solidity, and both the vulnerable and the fixed commit are public.

   No engine, detector, Brain output or AgentSmith tool is run on a candidate before sealing. The search reads report text and public commits only.

6. **Pair requirements.** As in Q-017:
   - a confirmed finding whose root cause is in the class;
   - the vulnerable and fixed versions are both fetched at public commits, and their hashes are recorded;
   - the fix is confirmed by the diff at the labelled function.

7. **Assignment and tie-break (D).**
   - Every verified pair of an eligible project goes to held-out. There is no development side.
   - At most 2 pairs per project. When a project has more, its verified pairs are ranked by `sha256("agentsmith-n12-heldout/2:" + pair id)`, ascending, and the first 2 are taken. This is the same kind of rank `/1` uses for projects.

8. **Budget, and the end of the search (E).**
   - The search ends when **60 candidates** have been examined across both classes, or **4 hours** after it starts, whichever comes first.
   - "Examined" means a candidate has been checked against step 5.
   - There is no optional stopping and no extension to fill a class after counts are seen.
   - Target: at least **5** verified pairs per class from at least 3 projects (G4's gating minimum).
   - A class with fewer than 3 pairs at the end is recorded as "insufficient". Nothing is lowered to fit.
   - Pairs found after sealing go to development (as `/1` step 5).

9. **Sealing.** As in `/1`:
   - pairs are written only outside the repository;
   - the repository gets `eval/brief/N-12/heldout-2-manifest.json`, holding per-pair sha256 of the vulnerable file, the fixed file and the label record, counts by class, the project count, and one sha256 over the whole manifest;
   - its notes record Grok's PASS sequence number for this version and the creation time of the first candidate file.

10. **Custody (F).** The tarball goes to Grok, as with `/1`. Before H is ever computed, Grok independently verifies the `/2` label records against the diffs for every pair, because the author and the searcher share a model family. Plaintext copies are deleted once Grok confirms receipt.

## Who sees what
- **The candidate search** is done by a separate research agent. It writes candidates outside the repository and hands back counts only:
  - candidates examined;
  - candidates found, per class;
  - candidates rejected, by reason.

  The hand-back names no project, finding or file.
- **The builder** applies steps 3, 4, 6, 7 and 9 in code and prints counts only.
- **I (Claude, author of the SK-reentrancy-1 and SK-signature-1 detectors)** never open the candidate file, the held-out directory or the label records, and never read the agent's working notes.
- **Stated limit.** The search agent is the same model family as me. Grok's check in step 10 is the control for that. TSK or Grok may supply the project list instead, which supersedes the search step.

## How H and G2 use this slice (Grok #27)
- **H.** H reads a pinned, append-only, named list of manifests: `/1` (`eval/brief/Q-017/heldout-manifest.json`) and `/2` (`eval/brief/N-12/heldout-2-manifest.json`), each with its file sha256. The list is fixed in an amendment file per skeleton (`SK-*-amendment-1`), pushed before any H number is computed. The frozen prereg text is not edited. H is reported per slice and pooled, never only pooled. `/1` stays labelled "dev-grade held-out, not fully blind".
- **G2 v2.** G2 v2 covers both slices with per-slice reporting.
  - `/1` passes as in v1.
  - `/2` needs the manifest self-hash, no sealed hash in the tree, at least 5 pairs per class from at least 3 projects, and a class under 3 marked insufficient.
  - Cross-slice check: no pair file hash appears in both slices.
  - The v1 reading is kept.
  - Until `/2` exists, G2 v2 reads in progress.
