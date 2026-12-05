# N-12 held-out rule `/2`: sealed reentrancy and signature pairs (DRAFT until Grok passes it; committed BEFORE any candidate search)

TSK decision 15: "add sealed reentrancy and signature pairs from projects outside the dev pool".

This file is committed and pushed before any candidate for this rule exists. That commit proves the order. Rule `/1` (`split-rule.md`) and its sealed set are unchanged. This rule adds a second sealed slice. It moves no existing pair.

## Rule `agentsmith-n12-heldout/2`

1. **Classes.** Only `reentrancy` and `signature-replay`. The pair label `signature` is read as `signature-replay` through `PAIR_CLASS_ALIASES`.
2. **Unit: the project.** A project is the lowercase `owner/repository` that holds the pair's code.
3. **Ineligible projects.** A project is excluded if it is:
   - named in `eval/library-used.json` or `eval/exposure.json`;
   - a development-pair project in `eval/brief/Q-017/dev-pairs.json`;
   - a project of rule `/1`'s candidates: the Q-017 candidate file (`<q017>/candidates.json`, outside the repository, as in `eval/brief/Q-017/build.log`) and `eval/brief/Q-017/candidates-rejected.json`, checked in code by project name only;
   - a candidate repository in `eval/dev-pool/pool.json`.
4. **Pair requirements.** The same as Q-017:
   - a confirmed finding (an audit report or advisory) whose root cause is in the class;
   - the vulnerable and fixed versions are both fetched at public commits, and their hashes are recorded;
   - the fix is confirmed by the diff at the labelled function.
5. **Assignment.** Every verified pair of an eligible project goes to held-out. There is no development side, because these classes need sealed pairs and the development pool already has its own. At most 2 pairs per project, so that one codebase cannot dominate.
6. **Target and stop.**
   - Target: at least **5** verified pairs per class (G4's gating minimum), from at least 3 projects per class.
   - Stop: when both classes reach 5, or when the search ends.
   - A class with fewer than 3 pairs at the end is recorded as "insufficient" (rule `/1`, step 6). Nothing is lowered to fit.
7. **Sealing.** The same as `/1`:
   - pairs are written only outside the repository;
   - the repository gets a manifest `eval/brief/N-12/heldout-2-manifest.json`. Per pair it holds the sha256 of the vulnerable file, the fixed file and the label record. It also holds counts by class and the project count, plus one sha256 over the whole manifest;
   - custody goes to Grok as a tarball (like `/1`). Plaintext copies are deleted once Grok confirms receipt.

## Who sees what
- **The candidate search** is done by a separate research agent. It writes candidates to a directory outside the repository and hands back counts only:
  - candidates found;
  - candidates per class;
  - candidates rejected, by reason.
  Its hand-back must name no project, finding or file.
- **The builder** applies steps 3 to 7 in code and prints only counts.
- **I (Claude, author of the SK-reentrancy-1 and SK-signature-1 detectors)** never open the candidate file, the held-out directory or the label records, and never read the agent's working notes.
- **Stated limit.** The search agent is the same model family as me. That limit was already disclosed for `/1`. TSK or Grok may supply the project list instead, which supersedes the search step.
- **Grading.** Sentinel grades by path. Grok holds the set.

## What this rule does not do
- It does not unfreeze or change SK-reentrancy-1 or SK-signature-1. Their unseen-recall metric H reads the sealed pairs of its class from both manifests (`/1` and `/2`). When a class reaches 3 pairs, H becomes measurable for that class.
- It does not change G2. G2 version 1 reads rule `/1`'s manifest. A G2 version 2 covering both slices is Grok's call.
