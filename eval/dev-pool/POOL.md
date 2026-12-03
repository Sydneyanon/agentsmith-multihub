# Development test pool: rules (fixed 2026-12-03, before any repository is examined)

**Purpose.** Unfamiliar, realistic contracts for development measurements of the Brain (LOOP-3 onwards), without spending protected
evaluation material. Owner mandate 2026-12-03: "set aside audit-contest repositories specifically for development testing. Keep this
pool completely separate from heldout5."

**Status of results from this pool: DEVELOPMENT EVIDENCE.** A repository becomes **seen** the moment any engine, rule or experiment
runs on it, and stays seen. Results here can never promote a candidate: the Forge's promotion gate requires a blind measurement
under `eval/heldout*` or `eval/blind*`.

## 1. Separation from heldout5 (and every later blind set)

The split is fixed by a hash, so neither side needs to see the other's list:

    key  = lowercase "owner/repository" (the GitHub full name, no URL, no ".git")
    half = first hexadecimal digit of sha256(key)
    0-7  -> development pool (this folder)
    8-f  -> reserved for blind sets (heldout5 and later); never used here, never examined here

- A repository in the reserved half is never cloned, listed or read by the development side, even if it would be ideal.
- A fork or copy of a reserved repository is treated as reserved (shared code base, checked by the selection rules below).
- Heldout5's approved brief does not yet contain the split. `eval/heldout5/AMENDMENT-2-PROPOSED.md` proposes it; it needs the owner's
  approval. **Until it is approved**, every repository this pool uses is also appended to `used.json` with its date, so that the
  heldout5 selector can be told to exclude it (counts and names only; nothing about results).

## 2. Source

- Public audit-contest repositories from the `code-423n4` and `sherlock-audit` GitHub organisations: the contest's code repository
  (not the findings or judging repository).
- **Contest end date after 2026-06-30.** That is after the knowledge cutoff of the model that writes and runs this project's code, so
  neither the author nor the Brain's code can carry memory of the code or its findings. The date is taken from the contest page or
  the repository's README and recorded.
- Development measurement only reads the **code**. It never reads the findings, judging or reports of a pool repository before its
  loop's result is written. (Reading them afterwards, for the author review, is allowed and recorded.)

## 3. Selection checks (all required; each recorded per candidate, pass or fail with the reason)

A candidate is examined in a fixed order: the pool's candidate list is the sources' repositories in the hash's development half,
sorted by contest end date (newest first), then by name. The first that passes every check is taken; every candidate examined
before it is recorded with the check it failed.

| id | check | rule |
|---|---|---|
| S1 | not seen | Not in `eval/exposure.json`; its name, and its `owner/repo` with and without the organisation, appear nowhere in this repository's files (search excludes the sealed folders, which are never read); not in `used.json`. |
| S2 | not a copy | No `.sol` file byte-identical to a `.sol` file of any seen repository recorded in this project (sha256 of contents). |
| S3 | real contract code | At least 5 in-scope `.sol` files for which `nonProductionReason(path)` (apps/api/src/analysis/target-eligibility.ts) is null, and at least 500 lines of such code. In-scope = the contest's declared scope when it lists one, else all production files. |
| S4 | dependencies | Every import of an in-scope file resolves inside the snapshot after submodules and declared remappings are fetched (read-only). |
| S5 | compiler | Every in-scope file's pragma admits one of the pinned solc versions of the verified tools image. A failure here is recorded against lesson L10; adding a compiler needs the owner's separate approval. |
| S6 | licence | A `LICENSE` file or SPDX identifiers in the in-scope files, all on the allowed list: MIT, Apache-2.0, BSD-2/3-Clause, ISC, MPL-2.0, GPL-2.0/3.0, LGPL-2.1/3.0, AGPL-3.0, BUSL-1.1 (local, non-production research use only). `UNLICENSED`, none, or anything else fails. |
| S7 | engines can analyse it | The structural analyzer builds its model of the in-scope files without a parse failure, and Slither compiles the target. Only pass or fail and the failure text are recorded: leads produced by this check are discarded unread and not stored. |

S1 to S6 look only at names, hashes, paths, pragmas, imports and licence text. S7 runs tools but keeps no result except success.

## 4. Records

- `pool.json`: every candidate examined, in order, with the check results (schema `agentsmith-dev-pool/1`).
- `used.json`: repositories that became seen through this pool, with the date and the loop that used them.
- These rules are never edited after the commit that adds them; changes are new, dated amendment files.
