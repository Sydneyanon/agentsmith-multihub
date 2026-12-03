# Draft: Brain verdicts and experience records

**Status: DRAFT. Not applied anywhere but throwaway test databases. Production application needs the owner's approval.**

`b1_brain_verdicts.sql` adds two append-only tables:

- `lead_verdicts`: the owner's verdict on a lead in the full vocabulary (confirmed, false positive, insufficient evidence, unresolved,
  out of scope, valid but wrong severity, duplicate), with the fields each needs (judged severity, what it duplicates, the scope basis).
- `experience_records`: one record per verdict, linked to the investigation (run), the lead and the verdict, carrying the outcome
  label, the reproduction outcome and what each engine recorded on the lead.

The code (`apps/api/src/brain/brain.ts`) checks for the tables at request time. Without them it behaves as today: four verdicts, and
the other three are refused with 409. With them all seven are accepted and every verdict writes an experience record.

What the base tables still record, so every existing reader keeps working:

| Verdict | `hypothesis_reviews` | lead withdrawn |
|---|---|---|
| confirmed, valid_wrong_severity | supports | no |
| false_positive | rejects | no |
| insufficient_evidence | needs_more_evidence | no |
| unresolved | inconclusive | no |
| out_of_scope, duplicate | none | yes, with the reason |

Relation to the 0009 draft (`t144-research-memory`): its `hypothesis_outcomes` is the engine loop's outcome record with its own
confirmation rules; it has no out-of-scope or severity outcome. If 0009 is promoted later, one of the two should become a view of the
other; that is a decision for that promotion, recorded here so it is not forgotten.

Not covered: misses and abstentions (they have no lead to attach to; they need ground truth from an evaluation), and any reader that
changes behaviour from these records. Stored experience is not learning.

Promotion: a numbered migration, the grants merged into `db/runtime-grants.json`, the rollback under `db/rollbacks/`.
