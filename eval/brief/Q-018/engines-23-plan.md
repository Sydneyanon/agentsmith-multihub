# Q-018: five engines on the 23 newly readable recovered contracts (plan, written before the run)

**Development measurement only.** Descriptive counts on 23 files, not a rate, not sealed evidence, no pass/fail rule.

## Files

The 23 rows of `active-image-run-3.json` (sha256 `fcbc03e6…`) that are `analysed=true` where the same (set, id) row of
`active-image-run-2.json` (sha256 `f53bc60b…`) is `analysed=false`. All are in set `recovered` (22 DeFiHackLabs entries;
mintofinance has two files). Source: the overnight recovered flat index (sha256 `3129234058e6…`). Each file's sha256 was recomputed
from the file and matches both the coverage row and the index.

Sealed check (done before this plan): the 23 sha256 were compared with the hashes in `eval/brief/Q-017/heldout-manifest.json` and
`eval/brief/N-12/heldout-2-manifest.json` (hashes only, as `scripts/readiness.ts` reads them). **0 dropped**, 23 kept.

| # | id (entry/target) | documented class | solc (run 3) | sha256 |
|---|---|---|---|---|
| 1 | `dfhl-20210502-spartan/56-0x3de669c4f1f167a8afbc9993e4753b84b576426f` | business-logic | 0.6.8 | `07d2eba3d397efb8ab505144bc6926f49faed5f578bcd7dfbef6ca2f4d944d41` |
| 2 | `dfhl-20210915-nimbus-platform/1-0xc0a6b8c534fad86df8fa1abb17084a70f86eddc1` | business-logic | 0.8.0 | `fb625913ca269048d40d09e1ea7d7d78af5f54fe538f538a0a38cbd36c04134b` |
| 3 | `dfhl-20211123-ploutoz/56-0x844fa82f1e54824655470970f7004dd90546bb28` | unclassified | 0.6.6 | `322c697c4fb0a290e3f1529616d0463fd392e5faab83a5f67f9a9f8e18c80ad7` |
| 4 | `dfhl-20221027-team-finance/1-0x48d118c9185e4dbafe7f3813f8f29ec8a6248359` | unclassified | 0.6.2 | `cebdf1dc43a76cdf32766eb83ccefaefb6bd7c6b3151f7c966459bbbf21532a9` |
| 5 | `dfhl-20230512-lw/56-0x7b8c378df8650373d82ceb1085a18fe34031784f` | price-manipulation | 0.8.6 | `1d2abee714eb0cb2d25047088976e69b8d3d43e2df76d72182d28c8d29653922` |
| 6 | `dfhl-20230513-bitpaidio/56-0x9d6d817ea5d4a69ff4c4509bea8f9b2534cec108` | business-logic | 0.8.14 | `9f50a5b7a5252092e4cfaa962fd0d2e5fd931f83bd68abcef5e0c2af4dddbc49` |
| 7 | `dfhl-20230721-sut/56-0xf075c5c7ba59208c0b9c41afccd1f60da9ec9c37` | business-logic | 0.8.14 | `904582240daedca264f4fa73f37b8c2db5c3b367be1eb0b68ed7a4f8ec557d24` |
| 8 | `dfhl-20230723-mintofinance/56-0x0d116ed40831fef8e21ece57c8455ae3b1e4041b` | signature-replay | 0.8.16 | `b58932086ee39577355f671a8a99693df00ea0d28e6d571fad7410187002312a` |
| 9 | `dfhl-20230723-mintofinance/56-0x6afe59db0cbfb23cc77a60dd103940eb6d05d7a2` | signature-replay | 0.8.16 | `3787720b945017b1c51d5291af570570df693067d1f2cc8022675783f3c0f50d` |
| 10 | `dfhl-20231013-wiselending/1-0x84524baa1951247b3a2617a843e6ece915bb9674` | arithmetic | 0.8.21 | `54c5ab26fa77e998ff5bc0f3951a59a72c230ba7197267c275400245a3f2468f` |
| 11 | `dfhl-20231217-bob/56-0x10ed43c718714eb63d5aa57b78b54704e256024e` | price-manipulation | 0.6.6 | `e405b7b96ef49519a429e6cfaf997209c1caa19cba0b8bbfa7de32c93981bb4a` |
| 12 | `dfhl-20240223-compounduni/1-0x50ce56a3239671ab62f185704caedf626352741e` | price-manipulation | 0.8.7 | `9debed23a2d8529c09ca0edc5ebd1c5a3fee915674f6db3f6d518f8fa1b89b5c` |
| 13 | `dfhl-20240305-woofi/42161-0xeff23b4be1091b53205e35f3afcd9c7182bf3062` | price-manipulation | 0.8.14 | `fde20ce226a5868e8bef3eb32f2b8816e420bf89f06fb14fae92309076233100` |
| 14 | `dfhl-20240309-unizenio/1-0x97b8210dfe6e970190c7496511f7318c91756a8b` | unclassified | 0.8.12 | `7e67f9d3c6c55a24a9bf60992d2c0be0babfedb52e9f0bebd3d38b6aebee7459` |
| 15 | `dfhl-20240813-vow/1-0x1bbf25e71ec48b84d773809b4ba55b6f4be946fb` | unclassified | 0.6.7 | `c06020f6fdedb28a88a89622c9165c3dc455cb92fe4497f17e5ba1c196dbe00f` |
| 16 | `dfhl-20250705-activepoolscrvusd/1-0xd7954a8c7fa74c97ad2545719ce82eae915d73f7` | unclassified | 0.8.24 | `bd7b0a95b32b17d149d8da328a0ba0f4fa3b0a4520838f778bf657dd8d7130b3` |
| 17 | `dfhl-20260625-oceanbpoolsidestaking/137-0xbb3051df2d3e408dae6e6daa2296bc6215f0dcfd` | token-accounting | 0.8.12 | `d5bc02f95c343ff351b8a388bb1965b26bcb7fe68b33230a06c3b87f28eceb71` |
| 18 | `dfhl-20260627-cookfinanceissuance/56-0x7db3cbaf736c049933a3af28dbed4a4442aa89d0` | price-manipulation | 0.6.10 | `4d5b1b3fd84050898007d8d049bca582b69e3ed180fe2cf9022831f65c209d66` |
| 19 | `dfhl-20260831-balancerv1bpool/1-0x2257aaac34bcb27900291f7b84ee2565a6cbac57` | arithmetic | 0.5.12 | `7ac2d64284a68ab5dbacaf3fa36c230d139dbee3cf052c55d244994cea406808` |
| 20 | `dfhl-20260909-etherfiatomicqueue/1-0xd45884b592e316eb816199615a95c182f75dea07` | access-control | 0.8.21 | `bc47a9e13542356f2cb5b1d2cb0c4a130b0c11735932e705de6237eabb2577b7` |
| 21 | `dfhl-20260930-mus/1-0x9bdf81e6066d32764b7e75a1b5577237e06d9364` | unclassified | 0.6.4 | `82c7f427750d8d50611d335625aedbf6a9ea6e287d9341dd43cc6b6af1eeff01` |
| 22 | `dfhl-20261006-setprotocol/1-0xb647a1d7633c6c4d434e22ee9756b36f2b219525` | arithmetic | 0.5.7 | `526433369dd4fb896e1efe4409da6eea6c0197ca4bdf45b1f2d33cb4252f10fe` |
| 23 | `dfhl-20261124-biswappoolv3/56-0xc83f96f87f586a858a14c89e16434460bac0b643` | unclassified | 0.8.16 | `d2b45d310c6a7eb203351f989ea2816f51b6654884f1987d7c2e7b0e97cc5c9e` |

Documented class = the `class` field of the entry in `library/records/entries.json` (sha256 `9b1b8d92…`, rule
`library-classes/2026-12-03`, a keyword rule on the incident title, tier T3, unchecked). 7 files are `unclassified`: they are
recorded as unclassed and left out of the hit count. 16 files (15 entries) are classed.

## Engines and settings

The overnight run5 path, unchanged: `docs/research-runs/brain-overnight-2026-12-04/scripts/run5.mts` (sha256 `741ea4a0…`), the
script that produced `recovered-run/run5-all.json`. `scripts/calibration/run.ts` is its promotion for Library entries and calls the
same frozen raw runners; it cannot read a flat index, so run5 is used. The only change in the copy
`engines-23-raw/run5-q018.mts` is that the tools image root is read from `AGENTSMITH_TOOLS_ROOT` (as `run.ts` does) instead of
the fixed `~/.cache/agentsmith-tools/image`. No engine code is changed.

- Structural: `cells.ts structuralRaw`.
- Slither: `cells.ts slitherRawRunner` on the verified image (solc chosen per file from the pragma, as in the coverage runs).
- Weirdness: `cells.ts weirdnessRaw`.
- APEX: `apex.ts apexRaw`.
- Foundry: `foundry.ts reproduceVersion` with the frozen templates on the Structural, Slither and APEX leads; no twin.
- The run5 path also runs the four frozen Stage 5 candidates (s5). They are kept in the raw output for parity and are not one of the
  five engines; they are not scored.
- Tools: `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`, verified before and after with
  `scripts/tools-image.sh verify` against lock `f0bb47807d03…`. Offline.

## Hit rule

An engine **catches** a file when it flags the entry's documented class, by the Library's own mapping:
`apps/api/src/library/classes.ts` `ENGINE_CLASSES` / `outcomeOf` (sha256 `1950f1ad…`), which `scripts/calibration/run.ts`
and the P1 scoreboard (`eval/brief/P1-scoreboard`) use: an outcome of `detected` on the vulnerable version.

- Only Structural and Slither claim classes in that mapping, and only reentrancy, access-control, initializer (Structural),
  unchecked-call and bad-randomness (Slither as weak-randomness). Weirdness, APEX and Foundry claim no class, so under this rule they
  cannot catch; they are reported under any-flag only.
- Among the 16 classed files only one class is claimed by any engine (access-control, etherfiatomicqueue). Stated now, before the run:
  at most 1 of the 16 can be caught under this rule.
- **Any-flag** is reported separately: Structural or Slither raised any class (Slither: also any detection), Weirdness asked at least
  one question, APEX reported at least one violation, Foundry reached `supports`.
- An abstention is not a negative; a flag is not a vulnerability.
- Comparison with the earlier run: the same rule is applied to every `run5-all.json` row of the same entry (which includes the
  earlier run of these same 23 files, when Slither did not compile them).

## Outputs

`engines-23-raw/` (the run's JSON and log), `engines-23-result.json`, `engines-23-result.md`. Results are descriptive dev data.
