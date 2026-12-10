<!-- GENERIC BOUNTY TEMPLATE: UNTESTED.
     It rests only on the Code4rena and Sherlock contest evidence in hunt-engine/report-study/. No bounty platform's
     pages (Immunefi, Cantina or others) were fetched or read for it, by rule. Before use on a real program, TSK checks the
     program's own page for its required fields, its severity table and its proof-of-concept rules, and adjusts this file.
     The structure below is the part of the contest evidence most likely to transfer: one root cause, a runnable proof,
     the affected party and amount, the fix.
     Box markers (added 10 Dec 2026): each "box: Name" comment line starts one box, so the hub can show and copy the
     report box by box. Keep every marker line exactly as written. Programmes on Immunefi and HackenProof have their
     own templates (immunefi.md, hackenproof.md). -->

<!-- box: Title -->

# <Function or contract> <does what wrong>, <so who loses what>

<!-- box: Asset / component -->
**Asset / component:** <contract name and deployed address if the program lists one; repository file:line>

<!-- box: Severity claimed -->
**Severity claimed:** <the program's own level name> — <one sentence tying it to the program's table row; quote the row>

<!-- box: Impact category -->
**Impact category:** <the program's category name, copied exactly from its page>

<!-- box: Summary -->
## Summary
<Two sentences: root cause and consequence.>

<!-- box: Vulnerability details -->
## Vulnerability details
<Root cause pointed at file:line, with 3-12 quoted lines, faulty line marked.>

<!-- box: Impact -->
## Impact
<Who loses what, how much, using only the PoC's numbers; preconditions; whether funds are at risk now on the deployed
contracts or only under a stated condition.>

<!-- box: Proof of concept -->
## Proof of concept
<Runnable test against a fork of the deployed contracts at a stated block, or against the repository at a stated
commit. Never against mainnet. Exact command, and the output lines that show the impact.>

<!-- box: Recommended fix -->
## Recommended fix
```diff
<smallest fix; tested or not>
```

<!-- box: References -->
## References
<Only links to code and documentation used above.>
