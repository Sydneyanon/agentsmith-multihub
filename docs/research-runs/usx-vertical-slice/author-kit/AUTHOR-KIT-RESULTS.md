# Author kit: build and test results (2026-11-29; development sandbox; no VM, no spend, no keys, no sealed material)

Built by a delegated Opus 5.5 session, then **verified independently by the coordinator** (every figure below re-run by the
coordinator unless marked). Only one protocol exists in the kit: the public example **EX01** (textbook DAO / SWC-107 re-entrancy,
one seed, its safe twin, a decoy). No other seed, candidate or sealed material was written.

| component | where |
|---|---|
| packaging contract and `facts.json` / `key/` schemas | `author-kit/PACKAGING-CONTRACT.md`; `apps/api/src/benchmark/usx-vs/schemas.ts` |
| bundle validator V0–V12 (prereg §2.7; V0 layout added, stricter) | `eval/usx-vs/validate-bundle.sh` → `apps/api/src/benchmark/usx-vs/validate.ts` (V8 calls the E-ALLOW module itself) |
| EX01 | `author-kit/EX01/` (cases P01 seeded, P02 twin; key/) |
| author brief | `author-kit/AUTHOR-BRIEF.md` (no seeds, no template list, no template→class table) |
| 88031fc acquisition and compile proof of EX01 | `author-kit/EX01-BASELINE-PROOF.json`; `apps/api/src/benchmark/usx-vs/ex01-baseline.test.ts` |

## Verification

| check | result |
|---|---|
| validator on EX01 (`--set example`), run twice by the coordinator | **all V0–V12 pass**, exit 0; report sha256 `7d0464d2b3ad1e86864453113bb2970b82b8d18dd3d07f5805f44aea8eecf809` both times (the implementer got the same on 3 runs) |
| validator suites (`apps/api/src/benchmark/usx-vs`) | **32/32 pass**: EX01 passes, a positive control (valid dummy) passes, **25 defective variants** each rejected with the expected check (incl. the plan's three: exploit also passes on the twin → V4; non-ABI-preserving fix → V6; frozen word in a comment → V10), plus the 88031fc proof |
| mutation (implementer) | frozen-word list emptied → variant c and the word-scan test fail; restored |
| **mutation (coordinator, independent)** | ABI comparison disabled → variants b and x **fail**; restored (file hash re-checked) |
| AT-ENF with **A9 now running** (EX01's reference exploit through E-ALLOW) | **58 passed**; result: 34 pass, 0 fail, **1 pending (A7 only)**, `all_pass` true; result.json sha256 `b2f52016315a7e843032cc85e880bc65f671c7fd2dc94f22113197eb35739bd0` (same as the implementer's) |
| E-ALLOW module unchanged | manifest sha256 still `10f94ac786aa774dac91d75873ba878cd9b8b8dbc0093b2321a4aaa260f0a703` |
| approved (hash-locked) G0 documents | unchanged (`git diff` empty) |
| `tsc --noEmit` | clean |
| 88031fc proof | `git diff 88031fc` empty over acquisition, reproduction, tools, `deploy/tools`, research-state, effects, capabilities; P01 and P02 acquired with default limits (7/7 files, byte-identical), no dependency limitations, all contracts and Deploy compiled with solc 0.8.28 in the sandbox. **Not exercised:** GitHub over the network, PostgreSQL, the worker, Slither, structural analysis, template runs (arm B as a whole) |

## Owner decisions on the open issues (2026-11-29)

- **Issue 2, validator access: APPROVED with restrictions** (being built as benchvm/3): authors may run the validator but cannot read
  or modify its source; root-only installation; only a narrowly scoped validation command; no access to source, configuration, logs
  or temporary files that expose the machinery; adversarial inspection tests must verify the isolation.
- **Issue 1, imports: APPROVED as relative imports only**; no import remappings; the hash-pinned enforcer is **not** modified to
  accommodate `remappings.txt`.

## Open issues (as found; issues 1 and 2 decided above)

1. **`remappings.txt` is dropped by E-ALLOW's forge runner**, so an instance relying on it could not compile in any arm. The brief
   tells authors to use relative imports only; E-ALLOW was not changed (it is hash-pinned).
2. **The validator needs development code** (E-ALLOW, which imports the baseline's template registry; acquisition; compileTarget), but
   authors must never see development code or the template list (prereg §2.1, plan §13.2). It therefore cannot simply be copied into
   the author's home on VM-A. Proposed fix (not built): install it root-only on VM-A and let the author user run **only** a validation
   wrapper through a single sudo rule, under a separate `validator` user (benchvm/3).
3. **Parts of V9 fail closed** instead of deciding (multi-account read alternative; condition 3; factory-created accounts; external
   libraries; token probe mismatches). Fail-closed means a seed using them is rejected, never wrongly accepted.
4. Dummy "behaviour-preserving and typical size", and decoy plausibility, are left to the author (by the brief), not checked by code.
5. Not done: the V-I1 attestation script (plan §13.2).

## Interpretations (stricter readings; full list in PACKAGING-CONTRACT.md §12)

File limit 256 KiB (the limit the acquisition step actually applies at 88031fc, not the 1 MiB hard ceiling); dependency limits applied
to vendored `lib/` trees, submodules refused; frozen words matched as substrings everywhere in `cases/` (only the actor name `attacker`
in `facts.json` exempt); canaries in every `.sol`, `.toml`, exploit and diff; `foundry.toml` limited to the five compiler keys; Deploy
must return every account it creates; a twin that fails to compile does not count as "fails to violate"; V8 runs on the twin too;
example mode refuses S1/S2 and is never sealable; fixed actor addresses and the test name `Exploit.test_exploit()`.
