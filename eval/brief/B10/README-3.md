# B10 registry 3: T-RE-CALLBACK@2, the reentrancy template with constructor arguments

**DRAFT.** TSK approved adding constructor-argument support. Not reviewed, not pinned for RP-2. Nothing in production, the workflow
steps, the frozen brain cycle or the registry-2 path uses it. No sealed set was read or graded, and no trial was launched.

Why: the registry-2 qualification (`qualification-plan.md`, `qualification-result.md`, commit 201b983) abstained on 11 vulnerable
entries (33 cases with their twins) as `unsupported_by_model` only because their constructor takes parameters. Registry 3 is a new
candidate version **beside** registry 2. Registry 2 and every file the registry-2 qualification pinned are unchanged.

## Files

| File | Role |
|---|---|
| `apps/api/src/engine/reproduction/registry-3.ts` | Re-exports registry 2 unchanged. Adds `T-RE-CALLBACK@2`, `CONSTRUCTOR_ARGUMENT_POLICY_3`, `REGISTRY_3_SHA256`, `preregistrationDigest3()` and `FROZEN_FILES_SHA256_3`. |
| `apps/api/src/engine/reproduction/template-author-3.ts` | `authorTest3` and the policy function `ctorArgumentFor3(type)`. Every other class goes to `authorTest2` (the frozen author for frozen classes). |
| `apps/api/src/engine/reproduction/derive-3.ts` | `derive3`: `T-RE-CALLBACK@2` derives by registry 2's `derive2` with the `@1` template, i.e. exactly as `@1`. |
| `apps/api/src/engine/reproduction/candidate-3.ts` | `routeClass3` and `runTemplateReproduction3`: `runTemplateReproduction2` with registry 3's author and derivation (frozen `compileTarget` and `runForgeTest`). |
| `apps/api/src/engine/reproduction/registry-3.test.ts` | The tests (synthetic, below). |
| `eval/brief/B10/qualify-3.ts` | The qualification driver (`qualification-3-plan.md`). |

There is no `foundry-3.ts`: registry 3 is not wired to the brain-cycle lead path. `preregistrationDigest3()` hashes `registry-3.ts`,
`template-author-3.ts`, `derive-3.ts` and the registry-2 `registry-2.ts`, `template-author-2.ts`, `derive-2.ts` they build on.

## The one change

`T-RE-CALLBACK@2` is `T-RE-CALLBACK@1` with the same oracle (`O-REENTER@1`), controls (C-HONEST, C-SEQ), credit strategy, argument
policy, attack, `REENTRY_DEPTH = 2`, `BLOCK_TIMESTAMP`, observations and outcome table (README.md). Only `applicability` and `setup`
differ in the registry entry, and a test checks that every other field is equal.

The harness is built from the harness registry 2's author renders for the same ABI **without its constructor entry**. Exactly these
textual changes are made, each to exactly one occurrence, or the author refuses (`input_invalid`):

1. The deployment line `bytes memory c = CODE;` becomes `bytes memory c = abi.encodePacked(CODE, abi.encode(<args>));`. This happens only
   when the constructor has inputs. The original creation bytecode is still never recompiled, and deployment is still `create` with
   value 0, pranked as the deployer.
2. The header comment and the test contract's name say registry 3 / `T-RE-CALLBACK@2`.

With no constructor inputs, the `@2` harness equals the `@1` harness apart from change 2, and a test checks this byte for byte.

## Constructor-argument policy (fixed before any run; types only)

| ABI type | value |
|---|---|
| `address`, `address payable` (contract and interface types appear in the ABI as `address`) | the deployer `0xD0D0` (never the attacker or a receiver) |
| `uintN`, `intN` (N = 8..256, step 8; `uint`/`int` = 256) | 1 |
| `bool` | true |
| `bytesN` (1..32) | `0x01` repeated |
| `string` | `"x"` |
| anything else: `bytes`, any array, tuples or structs, function types | abstain `unsupported_by_model` ("constructor parameter i of type T is outside the constructor-argument policy") |

- The policy is a function of the ABI type alone (`ctorArgumentFor3(type)`). It never sees a parameter name, a value, a comment or
  any other text of the target. Two constructors with the same types get the same arguments, and a test checks that renaming the
  parameters changes nothing.
- Every argument is recorded in the run's `author.facts_used.constructor_args` (index, type, value, rule).
- Principles taken from the APEX opt-in (`docs/apex-constructor-optin.md`): deterministic, documented, the same for every contract,
  every argument recorded, and anything the policy does not cover is refused, not guessed. The values differ from APEX's (integers are
  a fixed small value, 1, as TSK specified, not 1e18).
- What this buys is deployment. A contract whose constructor wires in a collaborator (for example a log contract) gets the deployer,
  an EOA with no code, so calls into it fail. The template then reports what it observes, which is usually `attack_not_executed`. That
  is a limit of the policy and says nothing about the contract.
- Unlike APEX, a placeholder argument does not withhold a `supports`. The oracle is unchanged: C-HONEST and C-SEQ run on the same
  deployment as the attack. That is why the qualification lists every fixed-version `supports` as a false proof.

## Abstain conditions (before forge runs)

These are the same as `@1` (README.md), except that "the constructor takes parameters" becomes the two conditions below.

- `unsupported_by_model`: a constructor parameter is outside the policy.
- `input_invalid`: the ABI has more than one constructor entry.

## Hashes

**Frozen and pinned files**, recorded in `FROZEN_FILES_SHA256_3` and re-hashed by a test. These are unchanged at `claude/b10-registry2`
201b983 and after this work.

| File | sha256 |
|---|---|
| apps/api/src/engine/reproduction/registry.ts | d2892f32c31d5196079ca0d13e4209ba054cea791e3e2a4cbd4097159ad42ef1 |
| apps/api/src/engine/reproduction/template-author.ts | db9907ae41a7243f7503be2b3803717ad9ae86d1c1d8e8652f1f797c8ff0362e |
| apps/api/src/engine/reproduction/derive.ts | 9df891232eb04ccc5f94588fbf9343983e1e63fe3e5ea9e76e458e65f6165a38 |
| apps/api/src/engine/reproduction/run-template.ts | 07e0de51836363889426a571e7285b32947e712e7b12116182a66b2cfb103184 |
| apps/api/src/engine/tools/foundry.ts | 86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35 |
| scripts/brain-cycle/foundry.ts | 8bc325d7bf24cb668ae2b847beec95a57ffbf1b36fe6c5a86aa92fa2cfec0c5a |
| scripts/brain-cycle/cells.ts | 0bff0a1d4a2819f39d0aeabe9f353a6dc7776b22d589218580410cd3da351647 |
| scripts/brain-cycle/apex.ts | eab8603dbee8edaffd7d0d9d4d79097ce0c8df86aaf92767baf476cd1fbe3a93 |
| scripts/brain-cycle/experiments.ts | d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0 |
| scripts/brain-cycle/prereg/stage3-experiments-1.frozen.json | 3d6da0dbe723c54179a237f6d9d11ac29d50e607626dd973b5f3f157dbc36a17 |
| scripts/brain-cycle/prereg/stage4-experiments-1.frozen.json | a93c69c9b20250becdf35f8516c1c86a58099230aaac9c68581d914394c5f1c7 |
| scripts/brain-cycle/prereg/stage5-experiments-1.frozen.json | e95f4f87877b0968d435c6b30c6571d2a8f6ed95b078cf954d10c028d7ad8bfc |
| apps/api/src/engine/reproduction/registry-2.ts | 2ac02f67686c4ee8bc8b0210c6ff1540d63b5086632323e418cf857bb47cb000 |
| apps/api/src/engine/reproduction/template-author-2.ts | 3a4973bdec015fd616919a180fdb9b6cc295a679dc302eaa5a88d6810ce5357c |
| apps/api/src/engine/reproduction/derive-2.ts | 1697637cbedf8ec32450ce049deef00c688744e91f9f87a47f8575a3e33afb74 |
| apps/api/src/engine/reproduction/candidate-2.ts | 7030c4d78dafe96d56bfd81a1787dd9ccd0a74c9235b65eb8e52bc6fedd63b25 |
| scripts/brain-cycle/foundry-2.ts | 96cb26d2c9d7ed4c7917440a43eb3cab68080919b0d5bfc60c09080df812ef95 |

`REGISTRY_2_SHA256` = feb04ede837c3d1af067b2acb70f4883ed39918d2480659d476248d0dc07f328 and `preregistrationDigest2()` =
aa833d5c7709561bbf7c869e87a2c23213b1094f77bbd9fbf3592aad5e79bb8d are unchanged.

**New (this draft).**

| Item | sha256 |
|---|---|
| `REGISTRY_3_SHA256` | ac2a0163126ec3dda7205b35ade786ac4b0dee6806735b479f12b194c33a58d7 |
| `preregistrationDigest3()` | 2d16178b94ee2211d97045720b3d0235058bebdf3bb491d7256e9a6cc2b38c68 |
| registry-3.ts | df3f9ab2b4ccb759a09f0e3b637013711306be84f066cf22318135433a5b66eb |
| template-author-3.ts | b1212501c0a3165d74e4d68bbf39168d40104f953aad8f6feaa7e50c4e8563f8 |
| derive-3.ts | 4a323c7e94f242fc4cbde701c0ba29fa2faa12db372b0c2e8b4d67b1b2434cf1 |
| candidate-3.ts | bc74002d74d5f21f0a8e634b5e3f5dbb069e5429511e09617ff2e481ac5dfae8 |

## Tests (`registry-3.test.ts`, 11, synthetic ABIs)

- **Pinned files.** Every frozen and pinned file matches `FROZEN_FILES_SHA256_3`.
- **Registry entry.** Registry 3 re-exports registry 2's templates as the same objects and adds only `T-RE-CALLBACK@2`. Its fields
  other than id, applicability and setup equal `@1`'s.
- **Hashes.** The registry hash and digest are distinct from registry 2's and the frozen ones.
- **Importers.** Only the registry-3 files import the registry-3 modules. `registry-2.test.ts`'s importer allow-list now also lists
  them, because they import registry 2, and they stay candidate-only.
- **Policy table.** Covered types and refused types, and the policy depends on types only.
- **Harness.** With no constructor inputs, the harness equals `@1`'s byte for byte apart from the header and name. With covered
  inputs, the deployment line is the only other change, and every argument is recorded.
- **Abstentions.** Uncovered constructor types, and every `@1` abstain condition still applies.
- **Routing.** Reentrancy goes to registry 3. The frozen classes get the frozen author's output.
- **Derivation.** `derive3` equals `derive2` over `@1` on every row of the outcome table.

## What it does not claim

The same limits as `@1` (README.md). Development data only. A run is a qualification check, not a rate. A constructor argument from the
policy is a placeholder, so a result on such a deployment is about that deployment.
