# Q-017 real vulnerable/fixed pairs, split by N-12 rule `agentsmith-n12-heldout/1`

Commands and console output: `build.log`. Builder: `scripts/calibration/pairs.ts` (test: `pairs.test.ts`).

## Method
- Candidates came from a research agent working from Code4rena mitigation READMEs, Sherlock issue numbers cited in fix commits, OpenZeppelin advisories and CHANGELOG entries, and the Parity 2017 fix commit. It worked from public clones, the GitHub search API and raw.githubusercontent.com. Repo-scoped REST and github.com pages returned 403 in that session, so titles, severities and labels come from search results and the finding pages were never opened. 29 candidates were rejected (`candidates-rejected.json`), most because the sponsor repository is private or removed.
- The builder took both versions of all 46 candidates from local clones (`git show <commit>:<path>`). All 92 files matched their recorded sha256, and all 46 name a fix commit plus a confirmation, so all 46 are verified.
- The split ran in code after the rule was committed (3644bd3). No project appears in `eval/library-used.json` or `eval/exposure.json`.

## Result
| Set | Pairs | Projects | Where |
|---|---|---|---|
| Held-out (sealed) | 15 | 7 | outside the repository only; `heldout-manifest.json` holds hashes and class counts, manifest sha256 `dba1c96ad77e5e484135cc885d1863a6907f549d55e51faf142e42b69b6b92b5` |
| Development | 31 | 10 | `dev-pairs.json` holds labels and provenance; sources are in a store outside the repository (third-party code, not committed) |

- Held-out by class: access-control 3, arithmetic 3, unchecked-call 3, denial-of-service 2, front-running 2, signature 2. Only three classes reach 3 pairs, so DoS, front-running and signature are "insufficient" on held-out (rule step 6). Reentrancy, initializer, time-manipulation and bad-randomness have no held-out pairs at all.
- Development by class: reentrancy 7, arithmetic 5, signature 5, access-control 3, initializer 3, DoS 2, front-running 2, time-manipulation 2, bad-randomness 1, unchecked-call 1.
- Against the locked thresholds (TSK decision 5): there are 46 real pairs from 17 projects, against the required 30 from 10. 8 classes have at least 3 pairs, against the required 6. Split by side, development alone has 31 pairs from 10 projects, and held-out has 15 pairs, the target the rule sets.

## Caveats (also in each dev entry's `notes`)
- Several fixes were matched by content, not by issue reference (GoodEntry, LooksRare, NextGen's large post-audit PR). Some labels are weak fits for their class: the one bad-randomness pair is a truncated token hash; the block.timestamp deadline could equally be front-running. The two Angle pairs share one commit and one finding, and so do the two Notional pairs.
- A few NextGen and coinbase findings lacked a "sponsor confirmed" label in search results. Some OpenZeppelin severities and two post-mortem URLs are from the agent's memory and are not verified.
- Licences vary: one BUSL-1.1, and NextGen's repo LICENSE (Apache-2.0) disagrees with its file SPDX (MIT). That is another reason sources are not committed.
- Several fixed versions need sibling files from the same PR to compile. Engines that compile may abstain on them.
- **Held-out blindness is partial, as `split-rule.md` disclosed.** The same model family found all candidates. The agent's hand-back report, which I read, named some candidates by id and gave doubts about them, and some of those projects are now held-out. I have not opened the held-out directory or its label records. I printed one candidate record before the split; it belongs to revert-finance/lend, which went to development. If TSK wants a cleaner held-out set, a `/2` rule with TSK's own salt or project choice replaces this one.
- **The held-out copy sits in this cloud container, which will be deleted.** TSK needs to decide where it lives (TSK decision 2) and take a copy. It can be rebuilt exactly from `candidates.json` plus the public commits, and the manifest hash checks the rebuild.

## Corrections after Grok's Phase 1 verification (QUALIFIED)

- `corrections.json` (development pairs only; the builder refuses a correction that names a held-out pair). Rebuilt with `--corrections` (`build-2.log`); the held-out manifest came out byte-identical (dba1c96a…), and the throw-away held-out output was deleted.
- `nextgen-randomizer-rng-tokenhash`: bad-randomness → business-logic. The stored token hash is not the specified hash; the random source is not predictable.
- `revert-lend-deadline-block-timestamp`: time-manipulation → front-running. `block.timestamp` as a swap deadline gives no protection against a held or reordered transaction.
- Angle: the redeemer and swapper pairs fix one finding (#24) and now count as one finding (`finding_group`). Development: 31 pairs, 30 findings, 10 projects.
- Classes with at least 3 development pairs: access-control 3, arithmetic 5, front-running 3, initializer 3, reentrancy 7, signature 5. Under 3: business-logic, denial-of-service, time-manipulation, unchecked-call.
- The Notional pairs that share one finding are held-out; I cannot correct held-out records. Grok holds that set now.
- Held-out label (Grok's decision 2): "dev-grade held-out, not fully blind". Custody: Grok (`heldout-tarball.json`); plaintext copies are deleted once Grok confirms receipt.
