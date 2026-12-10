<!-- HACKENPROOF REPORT TEMPLATE (10 Dec 2026). UNTESTED on a real submission.
     No HackenProof page was fetched, scraped or logged into for it, by rule. The box list is what is publicly known of
     HackenProof's report form: title, target (the programme's scope item), vulnerability type, severity, description,
     steps to reproduce / proof of concept, impact, and a remediation suggestion. Before the first real use TSK checks
     it against the live form.
     unverified: confirm against the live form:
       - the vulnerability type list (pick from the form's own list; the value here is a placeholder);
       - whether severity is chosen from a level list or computed from a CVSS vector (if CVSS, TSK sets the vector);
       - whether remediation is its own box (if not, paste it at the end of the description);
       - whether attachments are expected for the proof (the test file is in the package's test/ folder).
     Each "box: Name" comment line starts one box of the form, so the hub can show and copy the report box by box.
     Keep every marker line exactly as written; delete the other comments.
     Evidence for the writing rules: hunt-engine/REPORT-STYLE.md (rule numbers in brackets). Prose 250-600 words. -->

<!-- box: Title -->
# <Function or contract> <does what wrong>, <so who loses what>
<!-- [R1] Mechanism + effect, 8-16 words, function in backticks, no hedge words. -->

<!-- box: Target -->
**Target:** <the scope item exactly as the programme lists it: contract address, repository or URL>

<!-- box: Vulnerability type -->
**Vulnerability type:** <the form's category nearest the root cause, e.g. logic error, access control, rounding>

<!-- box: Severity -->
**Severity:** <Critical | High | Medium | Low: the programme's own level name>

<!-- box: Description -->
## Description
<Root cause first, in two to four sentences, pointing at file:line, then 3-12 lines quoted verbatim with the faulty
line marked // <- .>

```solidity
<quoted code>
```

<!-- box: Steps to reproduce -->
## Steps to reproduce
<Numbered steps that mirror the test, one call per step [R4]; then the test, the exact command and its output. Never
against mainnet: a local fork at a stated block, or the repository at a stated commit.>

1. <actor> calls `<function>(<args used in the test>)`
2. <...>

```solidity
<the replayed test, trimmed to setup, attack and the assertions that show the impact>
```

Run: `<exact command>`

Output (from our replay):
```
<the replay output lines, verbatim>
```

<!-- box: Impact -->
## Impact
<Who loses what and how much, using only the numbers the test prints or asserts; preconditions; whether funds are at
risk now on the deployed contracts or only under a stated condition [R5].>

<!-- box: Remediation -->
## Remediation
```diff
<smallest fix; say whether it was tested>
```
