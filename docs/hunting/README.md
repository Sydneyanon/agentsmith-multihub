# Hunting checklist (draft v0)

This folder holds a **draft** "modern hunting checklist" for AgentSmith's proof-writer, the agent that reasons about a
contract and writes a Foundry exploit test.

- [checklist-v0.md](checklist-v0.md): the readable checklist (12 bug classes).
- [checklist-v0.json](checklist-v0.json): the same content, machine-readable (one object per class with `questions`,
  `code_signals`, `invariants`, `poc_sketch` and `false_positive_traps`).

## Status

**Not active anywhere.** No agent prompt, brief, tool or runner reads these files. Nothing in this folder changes
AgentSmith's behaviour until a separate, approved change wires it in.

## How it will be tested

The checklist is a hypothesis: "giving the proof-writer this checklist raises the rate of correct, executable exploit
proofs without raising false claims". It will be measured as a with/without experiment on the dev library only:

1. Pre-register before any graded run: the frozen checklist version (by sha256), the case universe (dev library cases),
   the arms (proof-writer without the checklist vs with it, everything else identical: model, budget, tools, seed
   policy), the metric (proof passes the frozen grader; false-claim rate as a guard), the null and the pass rule.
2. Run both arms on the same cases; grade with the frozen grader.
3. Keep the result either way. A change to the checklist after seeing results is a new version (v1) and a new experiment.

Held-out, blind and sealed sets are not used to develop or tune this checklist.

## Source hygiene

The checklist was written generically from general security knowledge, in the spirit of the public catalogues named in
its Sources section. It names no specific protocol incident and draws on no individual 2023+ audit finding, CTF repository
or reserved evaluation source, so that it cannot leak answers into the evaluation sets.
