<!-- IMMUNEFI REPORT TEMPLATE (10 Dec 2026). UNTESTED on a real submission.
     No Immunefi page was fetched, scraped or logged into for it, by rule. The box list is what is publicly known of
     Immunefi's report form: the programme, the asset (target), the impact chosen from the programme's own list of
     in-scope impacts, the severity, a title, a description in four parts (brief / intro, vulnerability details, impact
     details, references) and a proof of concept. Before the first real use TSK checks it against the live form.
     unverified: confirm against the live form:
       - whether the severity is chosen separately or set by the impact chosen;
       - whether the description is one box holding the four parts, or four boxes (if four, paste them in order);
       - whether the proof of concept is its own box (Immunefi's PoC rules require one for most programmes).
     Each "box: Name" comment line starts one box of the form, so the hub can show and copy the report box by box.
     Keep every marker line exactly as written; delete the other comments.
     Evidence for the writing rules: hunt-engine/REPORT-STYLE.md (rule numbers in brackets). Prose 250-600 words. -->

<!-- box: Asset -->
**Asset:** <the in-scope asset exactly as the programme lists it: contract name and address, or repository and file>

<!-- box: Impact -->
**Impact:** <one impact copied character for character from the programme's list of in-scope impacts>
<!-- The check compares this line with the programme's impact list when the engine has it (PROGRAMME.json). Pick
     the impact the test shows, never a wider one [R6]. -->

<!-- box: Severity -->
**Severity:** <Critical | High | Medium | Low: the level the programme gives the impact above>

<!-- box: Title -->
# <Function or contract> <does what wrong>, <so who loses what>
<!-- [R1] Mechanism + effect, 8-16 words, function in backticks, no hedge words. -->

<!-- box: Description -->
## Description

### Brief / Intro
<Two or three sentences: the root cause, where it is, and what happens to whom if it is used on the deployed
contracts.>

### Vulnerability details
<Root cause pointed at file:line (link to the deployed source or the repository at a stated commit), then 3-12 lines
quoted verbatim, the faulty line marked with // <- .>

```solidity
<quoted code>
```

### Impact details
<Who loses what and how much, using only the numbers the test prints or asserts; preconditions; whether funds are at
risk now on the deployed contracts or only under a stated condition. One or two sentences tying it to the impact
chosen above; no severity essay [R6].>

### References
<Only links to the code and documentation used above.>

<!-- box: Proof of concept -->
## Proof of concept
<One sentence: where the test goes and what it shows. Immunefi programmes forbid testing on mainnet or public
testnets: the test runs on a local fork at a stated block, or against the repository at a stated commit.>

```solidity
<the replayed test, trimmed to setup, attack and the assertions that show the impact>
```

Run: `<exact command>`

Output (from our replay):
```
<the replay output lines, verbatim>
```

<Recommended fix, if the programme's form has no box for it, goes here as a short diff marked tested or untested.>
