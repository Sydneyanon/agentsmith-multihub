# AgentSmith Brain: architecture decision record

**Status:** decided by the owner, 2026-12-03. Facts only. Architecture: `architecture/agentsmith-brain.md`.

## Decisions
| # | Decision | Decided |
|---|---|---|
| 1 | **One central brain**: several specialist capabilities, several engines and AI specialists, one shared investigation state, one shared experience memory, one independent truth process, one supervisor (Sentinel) | 2026-12-03 |
| 2 | No merging of model weights; no rebuild from scratch; frozen baselines are never overwritten or silently replaced | 2026-12-03 |
| 3 | **Governing principle:** build the ability to know whether it is right before building the ability to decide what to do next. The architecture begins with the truth loop (lead, challenge, reproduction, adjudication, experience) | 2026-12-03 |
| 4 | First implementation milestone: a working, auditable path from suspicion to an independently supported verdict, with the decision ledger established alongside (decisions, predictions, non-actions and costs recorded before outcomes are known) | 2026-12-03 |
| 5 | Unresolved cases are recorded as unresolved, never forced to true or false. Known vulnerable, known remediated, adjudicated clean and uncertain cases are kept as four distinct kinds | 2026-12-03 |
| 6 | A discovery, a false positive, a miss, an abstention and a decision to stop are different experiences and are not equivalent training labels | 2026-12-03 |
| 7 | **No learned attention, routing or stopping policy until calibration has a defensible baseline.** New learned models wait for evidence; learned attention and action policies wait for outcome labels | 2026-12-03 |
| 8 | Sentinel supervises and measures only. Its plan (`architecture/sentinel-plan.md`) is not redesigned | 2026-12-03 |
| 9 | The name is AgentSmith Brain. It is not described as AGI | 2026-12-03 |
| 10 | Reproduction is the first engineering priority once the current release is verified; the architecture document does not delay it | 2026-12-03 |

## Authorisations
| Item | State |
|---|---|
| This decision record | approved |
| `architecture/agentsmith-brain.md` | approved |
| Mapping of existing components | approved |
| Shared interfaces specification | approved |
| Model inventory and checksums | approved once located: **nothing located** (below) |
| New learned models | wait for evidence |
| Learned attention or action policies | wait for outcome labels |
| Retraining or replacing `brain_v1` | not authorised |

## Model inventory (2026-12-03)
The owner stated on 2026-12-03 that **the bounty project has no `brain_v1`**; models in the owner's other projects are not part of
AgentSmith Brain. Search of this repository at `main`: no file named `brain_v1`, `discover.py`, `selfmodel.py` or `propose.py`; no
model weights; no training set; no model registry. `architecture/intelligence-model-compatibility.md` (2026-11-28) found none of the
twelve capabilities exists as a learned model. **Result: no model to inventory, no checksum to record, nothing frozen.** Nothing has
been recreated.

## Not changed by this decision
Every existing approval boundary (`ROADMAP.md` section 2.G, `approval-register.md`): production migrations, worker activation, paid
infrastructure, daily caps, AI budget, live-chain interaction, sealed evaluation material and report submission all still need the
owner's explicit approval.
