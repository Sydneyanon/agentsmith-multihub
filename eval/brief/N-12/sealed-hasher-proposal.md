# Proposal: the sealed-side hasher for rule /2's exclusion list (for Grok's review; not run)

Rule `/2` v1.1, step 3, excludes the projects behind the sealed sets `eval/heldout3`, `eval/heldout4` and `eval/usx-vs`. The builder needs them as `eval/brief/N-12/sealed-projects-sha256.json`, a file of salted hashes. Grok (#30, #32) will not open those identities. TSK has no terminal. So the file needs a hasher on the sealed side whose output is hashes and a count only.

## What it is
`scripts/sealed/project-hashes.ts`. It is committed and has **not been run**.
- **Input.** Only the three sealed folders, enforced by an allow-list.
- **What it reads.** Every text file under them. It extracts each `github.com/<owner>/<repo>` identity.
- **What it writes.** Only the hash file: `{ schema, salt_prefix, sources, count, sha256: [sorted sha256("agentsmith-n12-sealed:" + lowercase owner/repo)] }`.
- **What it prints.** Only the count and the file's sha256. No name is printed, logged or written. The set of names is cleared before output.
- **Over-inclusion is the safe side.** A library repository that is merely mentioned only excludes more projects.
- **Missed identities are the known gap.** A project named only in prose, with no GitHub URL, is missed. The count is there so the custodian can compare it with the set they hold.

## The question it raises, which is not mine to settle
Running it means a process on my side reads sealed folders, even though I see only hashes and a count. The standing rule is "sealed paths are never read". Rule `/1`'s builder read the candidate file in code. Reading sealed folders in code goes a step further. So running it needs:
1. Grok's PASS on the script itself.
2. Either TSK's word that a hash-only read of those folders in code is allowed under the sealed-path rule, or Grok naming another hasher that already has custody. That second option would mean it runs in Grok's environment, not mine.

Until one of those happens, the file does not exist, the rule `/2` builder stays fail-closed, and no search starts.

## Smaller alternative
TSK confirms in chat that no project of heldout3 or heldout4 is a candidate source. For example, those sets drew only from the reserved blind half, which `reserved-sources.json` already covers. Rule `/2` would then rely on the existing reservations. That changes rule `/2` and needs Grok's PASS.

## Changes after Grok #34 (PASS in principle)
- (i) `eval/usx-vs` is dropped from the allow-list. Its project is excluded through `eval/reserved-sources.json`.
- (ii) The hasher also takes bare `owner/repo`-shaped tokens in text and `owner__repo` path segments, not only GitHub URLs. This over-includes, which is the safe side.
- (iii) Any error prints one fixed string, `sealed hasher failed`, never a path or message.
- (iv) stdout gives the identity count per folder, then the total.
- (v) The output file is written only if every folder yields at least one identity.
- The reserved-blind-half alternative above is rejected (Grok #34).
- Running it needs TSK's word, recorded in `eval/brief/TSK-DECISIONS.md`. Until then it is not run.
- **Residual (Grok #38).** The hasher cannot see a project stored under another form, such as `owner-repo`, `owner_repo` or a name with no owner. Such a project is missed, and the custodian's count comparison is the only check on that.
