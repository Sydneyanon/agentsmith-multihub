# Corpus 5 brief, amendment 2: owner approval, with safeguards

**Approved by the owner 2026-12-03, subject to four safeguards. Status: NOT YET ACTIVE.** It becomes active only when this file's
safeguard table shows all four as VERIFIED, in a later dated file (`AMENDMENT-2-ACTIVATION.md`). Neither `BRIEF.md` nor
`AMENDMENT-2-PROPOSED.md` is edited: the approved text is exactly `AMENDMENT-2-PROPOSED.md`, sha256
`90552ce57ffac80804a3e548c5c637b234ecf70238957fe91a0a86261181c764`.

## The owner's safeguards, and how each is verified

| # | safeguard (owner, 2026-12-03) | how it is verified | state |
|---|---|---|---|
| G1 | Forks and copies are excluded | Development selection check S2 fails a fork whose parent is reserved or seen, and any repository sharing a `.sol` file's sha256 with a seen one; unit tests on both paths. | pending (being built in `selection.ts`) |
| G2 | The hash is calculated consistently from lowercase `owner/repository` | One exported function computes the split after normalising (URL, `.git`, slashes, case); test vectors; a test that no other code computes it. | pending (being built in `selection.ts`) |
| G3 | The selection process cannot quietly change the rule | `pool-integrity.test.ts` pins the sha256 of `AMENDMENT-2-PROPOSED.md` and `eval/dev-pool/POOL.md`; any change fails the test suite. Changes are new dated files only. | VERIFIED by this commit's test |
| G4 | The original heldout5 brief remains preserved | The same test pins `BRIEF.md` (sha256 `03a463dc…eb46030`), unchanged since its approval commit `837aeb9`, and `AMENDMENT-1-PROPOSED.md`. | VERIFIED by this commit's test |

## What activation means for the selector

When active, the selector receives `BRIEF.md` plus `AMENDMENT-2-PROPOSED.md` and, from the process owner, the names in
`eval/dev-pool/used.json` (names only). Nothing else from the development side.
