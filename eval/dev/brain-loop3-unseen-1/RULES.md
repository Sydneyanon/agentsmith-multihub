# LOOP-3 on real code, development measurement 1: rules (fixed before running)

**Status: DRAFT for the owner's review. Not run.** This file is written in two commits. The first (this one) fixes only the
selection rule, before any candidate repository is cloned. The rest of the rules, the runner and its tests follow in later commits,
still before anything is run.

## Selection of the repository (fixed before any clone)

Candidates, in this order:

1. `SunWeb3Sec/DeFiVulnLabs`
2. `kadenzipfel/smart-contract-vulnerabilities`
3. `sigp/solidity-security-blog`

The repository measured is the **first** candidate that meets all three criteria. Later candidates are not examined once one passes.
If none passes, LOOP-3 has no target and nothing is run.

- **(a) Clones read-only.** `git clone --filter=blob:none --no-checkout https://github.com/<owner>/<name>.git` into a scratch
  directory outside this repository, through the session's proxy. If the proxy or GitHub refuses, the refusal is recorded and the
  next candidate is taken. Only if a plain clone is refused may the session's `add_repo` tool be used, with access `read`, and then
  the plain clone is retried once.
- **(b) At least 20 `.sol` files at the default branch's HEAD.** HEAD is whatever the clone's `HEAD` resolves to (the remote default
  branch at clone time). A `.sol` file is a tree entry of `git ls-tree -r --full-tree HEAD` whose path ends in `.sol` (case
  sensitive) and whose mode is `100644` or `100755` (symbolic links `120000` and submodules `160000` are not files). No filter by
  directory, pragma or compiler: filtering by compiler would hide lesson L10.
- **(c) No file byte-identical to a `.sol` file of `crytic/not-so-smart-contracts` at
  `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`** (LOOP-1's repository). Both sides use the definition in (b). Each side's set is the
  set of sha256 digests of the files' contents (bytes only; paths and names play no part). The criterion fails if the two sets
  share any digest, the empty file included. The NSSC side comes from a fresh read-only clone of that repository checked out at that
  commit (the session may not run git in checkouts outside its own worktree).

Applying (a) to (c) means listing trees and hashing blob contents only. **Nothing in a candidate is read, opened, parsed, compiled or
analysed, and no engine, model builder or hypothesis rule is run on it**, before the runner runs under these rules.

What is recorded for the selected repository (filled in by the next commit, before the runner exists): the 40-hex HEAD commit,
the 40-hex tree of that commit, the number of `.sol` files and the **`.sol` manifest sha256**: the sha256 of the UTF-8 text made of one
line `<path>\t<sha256 of content>\n` per `.sol` file, ordered by the UTF-8 bytes of the path. The runner refuses any clone whose
HEAD, tree or manifest differs.
