# AgentSmith Brain: continuous learning (design, 2026-12-03)

Owner direction (2026-12-03): "Do not build the Knowledge Library as a storage facility. Build it as a permanent source of research,
reasoning, experimentation and improvement for AgentSmith Brain." Learning runs continuously; promotion stays behind evidence and approval
gates. This design extends `security-knowledge-library-audit-and-plan.md` and the Forge (`apps/api/src/brain/forge/`); it adds no new
system.

## The cycle

    intake -> study -> understanding map -> hypotheses and proposals -> experiments -> experience -> (intake priorities)

1. **Intake.** New library entries (vulnerable code, explanation, exploit or reproduction, fix, why the fix works) arrive with a label
   tier: T1 reproduced by an exploit or test, T2 accepted by judges with a fix commit, T3 extracted, unchecked. Every entry carries its
   source, licence, exposure and partition (library, development pool, blind). Library material never enters a blind partition (G-KISO).
2. **Study (automatic, deterministic).** Each new entry triggers: every engine on the vulnerable and the fixed version; the Brain's rules
   on both; comparison with existing entries of the same class. Results are records, not opinions: detected / missed on the vulnerable
   version, quiet / false alarm on the fixed version.
3. **Understanding map: what the Brain does not understand yet.** One row per vulnerability class, with a level DERIVED from the
   records, never asserted:
   - `insufficient evidence`: fewer than the minimum number of T1/T2 pairs (the default for every class);
   - `needs research`: enough pairs, and the engines miss most vulnerable versions;
   - `weak`: engines catch some, or raise false alarms on fixed versions;
   - `understood (synthetic and library)`: engines catch the vulnerable versions and stay quiet on the fixed ones;
   - `understood on real code`: in addition, a development-pool loop supports it. Nothing higher exists without a blind result.
   The thresholds are fixed in code and tested before the first map is drawn, and changed only by a new dated version of the rules.
4. **Hypotheses and proposals.** The map drives priorities: the weakest classes with enough evidence get proposals first (a new
   specialist, a rule change, an experiment capability), each citing the entries and lessons it acts on. The map also says which library
   material to seek next: a class with insufficient evidence raises the priority of intake for that class.
5. **Experiments.** Candidates are built, then qualified on the library's vulnerable/fixed pairs: any case the incumbent got right and the
   candidate gets wrong rejects it. Survivors are measured on the development pool, chosen by its fixed selection rule (never by the
   map, so the map cannot bias what counts as real code).
6. **Experience.** Each turn records what worked, failed or stayed uncertain, as lessons with a check, and updates the map.

## What runs by itself and what does not

- **Deterministic steps run unattended:** intake validation, study, the map, proposal ranking, qualification of an existing candidate.
  They need no AI call.
- **Building a new engine needs a builder.** AgentSmith Brain has no code-writing model of its own. A proposal is handed to a builder
  (a Claude Code session) that writes the candidate on a branch. The Brain decides what to build and judges it; it does not write it.
- **Promotion never runs by itself:** the owner, an independent reviewer and a blind measurement (Forge promotion gate). The cycle can
  study and experiment without limit; it cannot change a production engine.

## Where it runs (owner decision needed)

| option | cost | authority |
|---|---|---|
| A. A scheduled Claude Code session (for example daily) runs the deterministic cycle and, when the top proposal is new, builds its candidate on a branch. No merge, no deploy. | the owner's plan usage per run; no infrastructure | needs the owner's yes to create the scheduled task |
| B. The deterministic cycle on the existing (stopped) autopilot machine | small machine time | production machine: owner approval |
| C. A new machine | money | owner approval |

Recommended: A first, because it needs no infrastructure and keeps every change on a branch for review.
