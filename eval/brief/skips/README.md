# Per-file skip list (Grok's ask, 5 Dec)

Node 22.23.5, clean `npm ci`, `npm test`: 2,194 passed, 26 skipped. Node 24.23.0 skips the same 26. Test names: `skips-node22.json`.

| File | Skipped | Depends on | Reason |
|---|---|---|---|
| `apps/api/src/engine/enforcement/at-enf.test.ts` | 1 | always | A7 PENDING fixture |
| `apps/api/src/engine/enforcement/at-enf.test.ts` | 1 | always | describe.runIf(!canRun) placeholder around it.skip; never runs |
| `apps/api/src/engine/reproduction/candidate-ac-role-2.test.ts` | 1 | host | AGENTSMITH_TOOLS_ROOT unset: verifiedTools() with no argument finds no tools image |
| `apps/api/src/engine/reproduction/reproduction-templates.test.ts` | 4 | host | AGENTSMITH_TOOLS_ROOT unset: verifiedTools() with no argument finds no tools image |
| `apps/api/src/engine/tools/sandbox.test.ts` | 12 | host | AGENTSMITH_TOOLS_ROOT unset: verifiedTools() with no argument finds no tools image |
| `apps/api/src/engine/tools/tools-c4.test.ts` | 5 | host | AGENTSMITH_TOOLS_ROOT unset: verifiedTools() with no argument finds no tools image |
| `apps/api/src/engine/tools/tools.test.ts` | 1 | host | AGENTSMITH_SLITHER_BIN and AGENTSMITH_SOLC_BIN unset |
| `apps/api/src/library/kiso.test.ts` | 1 | host | AGENTSMITH_TOOLS_ROOT unset: verifiedTools() with no argument finds no tools image |

Total 26: 24 depend on the host (tools image or binaries); 2 are skipped on every host by design.

Against Grok's 93: Grok's skips are all host-dependent (not root, no tools image, forge-std, library store, Slither and Solc bins). Here the library store is present (`~/.cache/agentsmith-library`), so store-dependent tests run; tools-image tests skip on both hosts. I do not have Grok's per-file list, so the file-by-file match is left to Grok from this table.
