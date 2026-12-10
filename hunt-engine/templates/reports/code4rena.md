<!-- Code4rena report template. Evidence for each part: hunt-engine/REPORT-STYLE.md (rule numbers in brackets).
     Code4rena's form asks for: title, risk, links to the affected code, the finding text, and (for H/M) a proof of concept.
     Prose target: 250-500 words, code excluded [R8].
     Box markers (added 10 Dec 2026): each "box: Name" comment line starts one box of the submission form, so the hub
     can show and copy the report box by box. Keep every marker line exactly as written; delete the other comments.
     unverified: confirm against the live form whether Proof of Concept and Recommended mitigation steps are separate
     boxes or part of the finding text; if they are one box, paste them in order. -->

<!-- box: Title -->

# <Function or contract> <does what wrong>, <so who loses what>
<!-- [R1] Mechanism + effect, 8-16 words, function in backticks, no hedge words. On Code4rena, across 14,345 H/M
     submissions, titles of credited findings carried a causal link and an impact word clearly more often. -->

<!-- box: Risk -->
Risk: <High | Medium>

<!-- box: Links to affected code -->
Links to affected code: <github links with #L anchors, one per line>

<!-- box: Finding description and impact -->

## Finding description and impact

<Root cause first, in two to four sentences, pointing at file:line, then the quoted code:>

```solidity
<3-12 lines verbatim; mark the faulty line with // <- >
```

<Impact: who loses what, how much (numbers from the test only), under which conditions. One short paragraph.>

<Severity, one or two sentences: which part of Code4rena's severity wording this meets and why, e.g. assets can be lost
directly (High) or a function / availability is hit with stated assumptions (Medium). Do not argue beyond the facts.>
<!-- [R6] Only ~14% of C4 winners argue severity at all; when they do it is short. Over-claiming is the commonest loss:
     of 5,364 submissions filed as High in our C4 sample, 747 were credited as Medium and 3,186 not as H/M at all. -->

<!-- box: Proof of Concept -->
## Proof of Concept

<Where to drop the test, one line.>

```solidity
<the replayed test (or Rust #[test]); setup + attack + assertions that show the impact>
```

Run: `<exact command>`

<Numbered walk-through that matches the test, or a short arithmetic example using the test's own numbers [R4]:>
1. <...>
2. <...>

<!-- box: Recommended mitigation steps -->
## Recommended mitigation steps

```diff
<smallest fix; say whether it was tested>
```
