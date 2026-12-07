# SCOUT-4 build gate: why each project failed (after the gate; no tool changed)

The gate (`gate4.py`, tools as frozen in `prereg-tools.json` revision 2, commit 36969bd) ran on 7 Dec 2026. **No project
passed, so the pilot has no projects.** No AI step ran and no answer key was read. The gate log's one-line errors are
mostly a bare "Compiler run failed:", so the compile was re-run read-only, with the same harness, to see the real errors:

| Project | Step | Real cause |
|---|---|---|
| althea-liquid-infrastructure | c (build) | `@openzeppelin/contracts` not present: no dependency folder, no remappings |
| asymmetry | c | `@openzeppelin/contracts(-upgradeable)` not present: no dependency folder, no remappings |
| napier | c | `@openzeppelin/contracts@4.9.3` not present: no dependency folder, no remappings |
| panoptic | d (stub test) | builds; the stub's `forge-std/Test.sol` resolves to the project's empty `lib/forge-std` (Foundry's automatic library remapping wins over the harness's `forge-std/` remapping) |
| dittoeth | c | `node_modules` packages (solmate, chainlink, openzeppelin) not present; `interfaces/` remapping does not resolve |

So all five failures are in the dependency setup (`project_deps.py` from SCOUT-1, step a, returned success without
installing these packages) or in the harness (panoptic's forge-std). None of them says anything about the projects' code or
about the AI. Under §8.1 no tool changes after the gate, so fixing this needs TSK's decision on how to proceed.
