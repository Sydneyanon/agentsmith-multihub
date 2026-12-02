# DRAFT C2: a database index of the shared lead identity (key scheme 2)

- **Status:** draft only (updated 2026-11-28 for key scheme 2). **Not applied anywhere, and not needed for C2 to work or to be correct.**
  It was applied, exercised and rolled back on a throwaway local database (`scripts/c2-draft-check.ts`: a scheme-2 key computed by the
  application is accepted by the database guard, a wrong key is refused, the rollback leaves nothing behind). No application code uses it.
- **Requires:** 0007. Independent of the other drafts.
- **Needs the owner's approval** before it can become a migration (decision 11 of `docs/architecture/engine-inventory-and-coordination.md`:
  "a cross-run lead index, or R4 `hypothesis_contributions`: choose one").

## Is database enforcement required for correctness? No.

Checked for the C3.1 hardening (key scheme 2):

| requirement | where it is met today, without a table |
|---|---|
| a key that distinguishes issues inside one function and survives line shifts and file moves | derived in code from semantic characteristics (`lead-identity.ts: identifyLead`, `leadKey`) |
| the key, its anchor and the facts it was resolved from | `lead_keys` in the output of the producing step (`analyze_structure`, `slither_scan`), with `lead_key_scheme` |
| merge, split and relationship decisions with rule, facts, snapshot and model hash | computed by a pure resolver from those records (`resolveIdentities`) and recorded in the `build_dossier` output (`identity_resolution`) |
| integrity | every recorded key is re-derived from its recorded anchor on every read; a mismatch refuses the dossier (never repaired) |
| old records | a scheme-1 entry (`{hypothesis_id, lead_key}`, no `scheme`) is read as scheme 1, verified with the scheme-1 derivation and labelled legacy |
| continuity across snapshots | `leadContinuityOfSnapshot` scans the step outputs of the repository's snapshots |

Under option D the API derives the keys itself from its own sealed sources and its own stored model, so a worker cannot supply a key.
What the JSON does **not** give is listed below; none of it changes a result, only its cost and its protection at rest.

## What the draft would add

| object | why |
|---|---|
| `hypothesis_leads` (one row per hypothesis: key, anchor, pointer, the step that recorded it) | **Indexed cross-run lookup.** `leadHistory` and `snapshotKeyHistory` scan step outputs with `jsonb_array_elements` (bounded to the 200 most recent snapshots of a repository); fine for tens of runs, wrong for thousands. |
| primary key on `hypothesis_id`, append-only trigger | **One key per hypothesis, enforced by the database.** `workflow_steps.output` is written once by the application, but the database does not make it immutable the way it does research records (the integration test rewrites a step output as the schema owner to show what the reader then does: it refuses a key that does not match its anchor). |
| `hypothesis_leads_guard` | the key must be the key of the anchor stored beside it, checked by the database too. |
| view `lead_key_groups` | leads that share a key in a snapshot, readable in SQL. It is the candidate grouping only; the merge/split decision stays in the application. |

## What it deliberately does not do

- It does not merge, edit or supersede hypotheses, and it adds nothing to the independence rules (0016 is untouched).
- It does not store identity decisions or relationships. If those must be queryable across runs, that is a second table (one row per
  decision, append-only) and a separate proposal; today they are in the dossier step's output.
- It does not accept scheme-1 keys, and it does not migrate old records: they stay in the step outputs, labelled legacy.
- It does not replace the JSON record: the step output stays the provenance of who recorded the key and when.

## Known limit of the database guard

The guard rebuilds the application's canonical JSON in SQL and orders the mechanism tokens by byte. JavaScript orders strings by
UTF-16 code unit, so a token containing a character outside the Basic Multilingual Plane could be ordered differently. The insert is
then **refused**, never accepted with a guessed key; the JSON record is unaffected.

## Grants (if promoted)

`SELECT, INSERT` on `hypothesis_leads` and `SELECT` on `lead_key_groups` for the runtime role; nothing else.

## Rollback

`c2_lead_identity.rollback.sql` drops the view, the table and the guard function.
