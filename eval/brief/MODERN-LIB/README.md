# MODERN-LIB: a study library of modern exploit techniques (2023–2025)

**Study material only.** This library is for teaching the hunter. It is not an exam and not a development fold:
- no engine, analyser, grader, rule, Slither or AgentSmith detection tool was run on anything here;
- no PoC was compiled or run;
- no RPC or live chain was touched.

Built 2026-12-06 on branch `claude/modern-lib` from `origin/main` (b269058), under TSK decision 29: study material is everything
dated up to 2025-12-31; 2026 onwards is exam-only.

## Result

| | count |
|---|---|
| entries | **99**: 50 from 2023, 27 from 2024, 22 from 2025 |
| with a Foundry PoC (DeFiHackLabs, pinned commit, file sha256 recorded) | **97**; 102 PoC files in all, every one a fork test that needs an archive RPC |
| post-mortem only (no PoC) | 2: Ronin bridge 2024-08, Tornado Cash governance 2023-05 |
| mechanism confidence `high` / `medium` | 61 / 38 (see "Limits") |
| sealed matches | **0**: 102 PoC files checked against 70 (pairs rule) and 74 (wide rule) held-out sha256 values |
| reservation drops | 0 entries dropped by name token or blind half. The 5 Biconomy (Code4rena 2023-01) ERC-4337 candidates were dropped before the build; see "Sealed and reservation checks" |
| entries dated 2026 or later | 0. The build stops on any date outside 2023-01-01..2025-12-31 |

### By technique class and year

| class | entries | 2023 | 2024 | 2025 | Foundry PoC | confidence high |
|---|---|---|---|---|---|---|
| oracle-manipulation | 12 | 5 | 5 | 2 | 12 | 6 |
| vault-share-inflation (donation, empty market, ERC4626) | 12 | 7 | 2 | 3 | 12 | 6 |
| reentrancy (state-changing) | 9 | 5 | 3 | 1 | 9 | 5 |
| callback-trust (unvalidated pools, markets, lenders, hooks) | 8 | 4 | 2 | 2 | 8 | 5 |
| signature-auth (signatures, permit, ERC-2771, ERC-6492, multisig) | 7 | 2 | 1 | 4 | 7 | 7 |
| precision-rounding (incl. unsafe casts and overflow) | 6 | 2 | 1 | 3 | 6 | 2 |
| bridge-cross-chain | 6 | 2 | 4 | 0 | 5 | 4 |
| arbitrary-call (approval draining) | 6 | 2 | 4 | 0 | 6 | 3 |
| amm-math (incl. pool initialisation) | 5 | 3 | 1 | 1 | 5 | 3 |
| read-only-reentrancy | 5 | 5 | 0 | 0 | 5 | 5 |
| access-control-initializer | 5 | 2 | 2 | 1 | 5 | 4 |
| solvency-liquidation | 4 | 2 | 0 | 2 | 4 | 3 |
| storage-proxy-transient | 3 | 2 | 0 | 1 | 3 | 2 |
| token-mechanics | 3 | 2 | 1 | 0 | 3 | 2 |
| governance | 2 | 1 | 1 | 0 | 1 | 1 |
| compiler-language | 2 | 1 | 0 | 1 | 2 | 1 |
| reward-accounting | 2 | 2 | 0 | 0 | 2 | 2 |
| slippage-mev | 2 | 1 | 0 | 1 | 2 | 0 |
| account-abstraction (ERC-4337) | **0** (gap) | | | | | |
| **total** | **99** | 50 | 27 | 22 | 97 | 61 |

Each row also carries `library_class`, mapped onto the repository vocabulary (`apps/api/src/library/classes.ts`).

### By source

| source | entries | use |
|---|---|---|
| DeFiHackLabs `SunWeb3Sec/DeFiHackLabs` @ `2e8e2b33` (Apache-2.0, educational disclaimer) | 97 | incident date, label, loss and links from `past/<year>/README.md`; the PoC file (referenced by URL and sha256, not vendored) |
| public post-mortems / disclosures (Ronin, Tornado Cash) | 2 | mechanism, date |
| Code4rena 2023-01-biconomy report | 0 | read, then dropped (blind half) |

- **Library overlap.** All 97 DeFiHackLabs entries are also in the Knowledge Library, which holds the DeFiHackLabs **titles**
  (`library_overlap` gives the id). The Library has the title and a short note. MODERN-LIB adds the mechanism, the root-cause
  location, the technique class and the checks in `techniques.md`. Overlap is allowed for study material.
- **Spread.** The class spread follows real 2023–2025 losses: oracle manipulation and vault inflation lead. Governance,
  compiler bugs, reward accounting, slippage and storage or transient-storage bugs have 2–3 entries each, and ERC-4337 has none.
  The reason is that the classes are rare among exploits with a reproducible PoC, not that a cap was applied.

## Method

1. **Incident list.** `scripts/parse_dhl_lists.py` parses `past/2023/README.md`, `past/2024/README.md` and `past/2025/README.md` of
   DeFiHackLabs (sparse checkout; only `past/2023..2025` and `src/test/2023-*..2025-*` were checked out). The result is 563
   incidents with date, label, loss, PoC path and links (`sources/dhl-incidents-2023-2025.json`). The main `README.md` (which lists
   2026 incidents) and every `src/test/2026-*` folder were never checked out or read.
2. **Selection by hand.** About 100 incidents were chosen for a clear, teachable mechanism and an even spread across classes. Token
   rug pulls, unverified-contract incidents with no known mechanism, and repeats of a technique already covered were left out. Two
   post-mortem-only incidents were added where no PoC exists but the technique matters (an initializer threshold in a bridge, a
   metamorphic governance proposal).
3. **Mechanism text** (`sources/entries-src.json`). This was written by hand for each entry. Its inputs were the PoC (attack
   function and header comments, read in the sparse checkout), the links DeFiHackLabs cites, and public knowledge of the incident.
   Most post-mortem hosts were blocked (below), so the linked analyses were **not** re-read here. Each entry carries
   `mechanism_confidence`:
   - `high`: the mechanism is widely documented and the PoC agrees with it;
   - `medium`: the outline is certain but a detail (an exact function name or the order of steps) is from memory or inferred from
     the PoC.
4. **Build** (`scripts/build_modernlib.py`). This step joins the entries with the incident list and checks every date is in the
   window. It hashes every PoC file, runs the sealed and reservation checks, records the Library overlap, reads the chain from the
   PoC's `createSelectFork`, and writes `manifest.json`.

Reproduce:

```sh
git clone --filter=blob:none --sparse https://github.com/SunWeb3Sec/DeFiHackLabs dhl && cd dhl && git checkout 2e8e2b333c9a4b1662a40f76ff3173a7df0aca41
git sparse-checkout set --no-cone '/past/2023/' '/past/2024/' '/past/2025/' '/src/test/2023-*/' '/src/test/2024-*/' '/src/test/2025-*/' '/LICENSE'
python3 -I eval/brief/MODERN-LIB/scripts/parse_dhl_lists.py <dhl> /tmp/cand.json
python3 -I eval/brief/MODERN-LIB/scripts/build_modernlib.py <repo root> <dhl> /tmp/cand.json eval/brief/MODERN-LIB/manifest.json
```

## Sealed and reservation checks

The sealed check uses hashes only, as DEV-LIB did. No sealed path was opened:
- `eval/heldout*`, `eval/benchmark-b`, `eval/adjudications`, `eval/blind*`, `eval/dev-pool`, `eval/usx-vs`;
- the scratchpad folders q017, sealed-topup-2 and bounty-1, and `scratchpad/tasks/*.output`.

| check | method | result |
|---|---|---|
| held-out file hashes, DEV-LIB rule | every `*sha256` value inside `pairs` of `eval/brief/Q-017/heldout-manifest.json` and `eval/brief/N-12/heldout-2-manifest.json`, read in code (70 values) | 102 PoC files checked: **0 matches** |
| held-out file hashes, wide rule | every 64-hex value anywhere in the same two files (74 values) | **0 matches** |
| blind half | sha256(lowercase owner/repo) starting 8-f is reserved (`eval/reserved-sources.json`, `blind-half`). Applied to every repository an entry uses or cites | DeFiHackLabs is in the development half. 0 cited repositories removed. **Code4rena `2023-01-biconomy-findings` is in the blind half**, so the 5 ERC-4337 candidates from that contest were dropped |
| reserved name tokens | the `name-token` reservations of `eval/reserved-sources.json`, matched in code as whole words of each entry's name and protocol; only counts printed | 0 dropped |
| dates | build stops on any date outside 2023-01-01..2025-12-31 | 0 out of window |

**What the hash check can and cannot show.** The sealed sets hold contract source files. MODERN-LIB stores no victim source: the
block explorers were unreachable, and none was fetched. So the hashes checked are those of the DeFiHackLabs PoC files, and a match
there was unlikely from the start. The check proves that no stored or referenced file is a sealed file. It does **not** prove
that no sealed case comes from the same protocol.

**Gaps: sealed sets this task had no allowed hash manifest for (not opened, not checked).**
1. **Project-level sealed lists.** `eval/brief/N-12/sealed-projects-sha256.json` and `dev-pool-projects-sha256.json` (salted
   project hashes), and the in-code `eval/blind-exclusions.json` that `scripts/re-corpus/project-check.ts` reads. That script was
   **not** run, because it opens `eval/blind-exclusions.json`, a sealed path for this task.
2. **The `/2` signature-replay top-up** (`eval/brief/N-12/topup-sr-manifest.json`, decision 26) and the sealed-topup-2 scratch set.
3. **The RP-2 case set** (2023+ audit findings, in Grok's custody). No case manifest is committed yet.
4. **bounty-1** (decision 27). Nothing about it is in the repository.

Two things reduce the risk. MODERN-LIB holds no audit-contest finding: every entry is a real incident or a public post-mortem.
RP-2 and `/2` draw on audit findings that have fix commits. Even so, **before this branch is merged, the main session (or Grok)
should run the project-level check** (`project-check.ts` with the sealed project lists) over the 99 protocol names. Any hit should
be dropped.

**Disclosed reads.** The Code4rena `2023-01-biconomy-findings` `report.md`, and four files at commit `53c8c382` of
`code-423n4/2023-01-biconomy`, were read **before** the blind-half rule was applied to them. Nothing from them is in this
library, and the scratch copies are kept out of the repository.

## Blocked hosts (agent proxy, CONNECT 403; recorded, not worked around)

`rekt.news`, `code4rena.com`, `medium.com` (and `*.medium.com` blogs), `blog.verichains.io`, `www.halborn.com`, `etherscan.io`
(and the other explorers, as in the Library). GitHub over git, and `raw.githubusercontent.com`, were reachable. `api.github.com` and
`github.com` web pages returned 403 for some paths. `x.com` answered but serves no readable content without JavaScript. Every
post-mortem link in `manifest.json` is kept as a reference only.

## Files

- `manifest.json` (schema `agentsmith-modern-lib/1`) has one row per entry:
  - id, date (and where it came from), year, name, protocol, chain;
  - `technique_class`, `library_class`, the source's own label, loss;
  - mechanism, `root_cause_location`, `mechanism_confidence` and basis;
  - sources (URLs);
  - `foundry_poc` (path, pinned URL, sha256, line count, fork flag, run command, sealed match);
  - `library_overlap`, `sealed_check`;
  - `checks` holds the counts above.
- `techniques.md`: the teaching catalogue. For each class it gives how the attack works, what to look for in code, and the
  invariant or fuzz property that catches it, with entry ids.
- `sources/entries-src.json`: the hand-written mechanisms and classes (the builder's input).
- `sources/dhl-incidents-2023-2025.json`: the parsed DeFiHackLabs 2023–2025 incident list (metadata only, Apache-2.0).
- `scripts/parse_dhl_lists.py`, `scripts/build_modernlib.py`.

No third-party repository is vendored. The PoCs are referenced by pinned URL and sha256.

## Limits

- **Mechanisms are not re-verified from primary post-mortems.** The hosts were blocked. 38 entries are marked `medium`: their
  outline is right, but a function name or step order may be off. Before teaching a `medium` entry as fact, read its PoC.
- **No PoC was run.** All 97 are fork tests that need an archive RPC. Running them is a separate decision (no RPC is approved for
  this).
- **Root-cause locations are function-level and come from public analyses and the PoCs.** No verified victim source was fetched,
  so there are no line numbers and no vulnerable/fixed twins.
- **Thin classes.** ERC-4337 (0), governance (2), compiler (2), transient storage (1, SIR). `techniques.md` gives general
  checks for these. They need another source, for example audit contests that pass the reservation checks, once the
  project-level sealed check is available to the builder.
- All of it is public and almost certainly in model training data. That is acceptable for study material, but MODERN-LIB must
  never be used to measure the hunter.
- The Knowledge Library's DeFiHackLabs import (`library/records/entries.json`, commit `2e8e2b33`) includes **175 2026-dated incident
  titles**. Under decision 29 those are exam-side. This library did not read them, but the Library holds them; TSK should decide
  whether to remove them.
